<?php

declare(strict_types=1);

namespace RehabAI;

use PDO;
use Throwable;

final class Router
{
    public function __construct(
        private readonly Database $db,
        private readonly MlClientInterface $mlClient
    ) {
    }

    /**
     * @param array<string, string> $headers
     * @param array<string, mixed> $query
     * @return array{status: int, body: array<string, mixed>}
     */
    public function dispatch(
        string $method,
        string $uriPath,
        array $headers = [],
        string $rawBody = '',
        array $query = []
    ): array {
        $path = '/' . trim($uriPath, '/');
        if ($path === '/') {
            return [
                'status' => 200,
                'body' => [
                    'service' => 'RehabAI PHP Backend Orchestrator',
                    'status' => 'running',
                    'endpoints' => [
                        '/api/health',
                        '/api/auth/register',
                        '/api/auth/login',
                        '/api/auth/me',
                        '/api/catalog',
                        '/api/features',
                        '/api/predict',
                        '/api/predict/batch',
                        '/api/history',
                        '/api/insights',
                    ],
                ],
            ];
        }

        $normalized = str_starts_with($path, '/api/') ? substr($path, 4) : $path;

        if ($method === 'OPTIONS') {
            return ['status' => 204, 'body' => []];
        }

        if ($method === 'GET' && $normalized === '/health') {
            return $this->handleHealth();
        }
        if ($method === 'POST' && $normalized === '/auth/register') {
            return $this->handleRegister($this->decodeJsonBody($rawBody));
        }
        if ($method === 'POST' && $normalized === '/auth/login') {
            return $this->handleLogin($this->decodeJsonBody($rawBody));
        }
        if ($method === 'GET' && $normalized === '/auth/me') {
            return $this->handleMe($headers);
        }
        if ($method === 'POST' && $normalized === '/auth/logout') {
            return $this->handleLogout($headers);
        }
        if ($method === 'GET' && $normalized === '/catalog') {
            return $this->handleCatalogList();
        }
        if ($method === 'GET' && preg_match('#^/catalog/(\d+)$#', $normalized, $matches) === 1) {
            return $this->handleCatalogDetail((int) $matches[1]);
        }
        if ($method === 'GET' && $normalized === '/features') {
            return $this->proxyGet(fn (): array => $this->mlClient->features());
        }
        if ($method === 'GET' && $normalized === '/insights') {
            return $this->proxyGet(fn (): array => $this->mlClient->insights());
        }
        if ($method === 'POST' && $normalized === '/predict') {
            return $this->handlePredict($this->decodeJsonBody($rawBody), $headers);
        }
        if ($method === 'POST' && $normalized === '/predict/batch') {
            return $this->handlePredictBatch($this->decodeJsonBody($rawBody), $headers);
        }
        if ($method === 'GET' && $normalized === '/history') {
            return $this->handleHistoryList($query);
        }
        if ($method === 'DELETE' && $normalized === '/history') {
            return $this->handleHistoryClear();
        }
        if ($method === 'DELETE' && preg_match('#^/history/([a-zA-Z0-9_-]+)$#', $normalized, $matches) === 1) {
            return $this->handleHistoryDelete($matches[1]);
        }

        return [
            'status' => 404,
            'body' => ['error' => 'Endpoint not found.', 'path' => $path],
        ];
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleHealth(): array
    {
        $historyCount = (int) $this->db->pdo()->query('SELECT COUNT(*) FROM predictions')->fetchColumn();
        $catalogCount = (int) $this->db->pdo()->query('SELECT COUNT(*) FROM gesture_catalog')->fetchColumn();

        try {
            $mlHealth = $this->mlClient->health();
            return [
                'status' => 200,
                'body' => [
                    'status' => 'running',
                    'backend_ready' => true,
                    'php_version' => PHP_VERSION,
                    'orchestrator' => 'PHP 8 + SQLite',
                    'ml_service_connected' => true,
                    'model' => $mlHealth['model'] ?? 'XGBoost',
                    'model_version' => $mlHealth['model_version'] ?? '1.0',
                    'task' => $mlHealth['task'] ?? 'classification',
                    'features_required' => $mlHealth['features_required'] ?? 77,
                    'trees' => $mlHealth['trees'] ?? 100,
                    'history_count' => $historyCount,
                    'catalog_count' => $catalogCount,
                ],
            ];
        } catch (Throwable $err) {
            return [
                'status' => 200,
                'body' => [
                    'status' => 'degraded',
                    'backend_ready' => false,
                    'php_version' => PHP_VERSION,
                    'orchestrator' => 'PHP 8 + SQLite',
                    'ml_service_connected' => false,
                    'ml_error' => $err->getMessage(),
                    'history_count' => $historyCount,
                    'catalog_count' => $catalogCount,
                ],
            ];
        }
    }

    /**
     * @param array<string, mixed>|null $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleRegister(?array $payload): array
    {
        if ($payload === null) {
            return ['status' => 400, 'body' => ['error' => 'Invalid JSON body.']];
        }

        $name = trim((string) ($payload['name'] ?? ''));
        $email = strtolower(trim((string) ($payload['email'] ?? '')));
        $password = (string) ($payload['password'] ?? '');
        $role = trim((string) ($payload['role'] ?? 'clinician'));

        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 6) {
            return [
                'status' => 422,
                'body' => ['error' => 'Provide name, valid email, and password (min 6 characters).'],
            ];
        }

        $pdo = $this->db->pdo();
        $exists = $pdo->prepare('SELECT id FROM users WHERE email = ?');
        $exists->execute([$email]);
        if ($exists->fetch() !== false) {
            return ['status' => 409, 'body' => ['error' => 'An account with this email already exists.']];
        }

        $now = gmdate('c');
        $stmt = $pdo->prepare(
            'INSERT INTO users (name, email, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->execute([$name, $email, $role !== '' ? $role : 'clinician', password_hash($password, PASSWORD_DEFAULT), $now]);
        $userId = (int) $pdo->lastInsertId();

        $token = bin2hex(random_bytes(24));
        $pdo->prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)')->execute([$token, $userId, $now]);

        return [
            'status' => 201,
            'body' => [
                'token' => $token,
                'user' => [
                    'id' => $userId,
                    'name' => $name,
                    'email' => $email,
                    'role' => $role !== '' ? $role : 'clinician',
                ],
            ],
        ];
    }

    /**
     * @param array<string, mixed>|null $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleLogin(?array $payload): array
    {
        if ($payload === null) {
            return ['status' => 400, 'body' => ['error' => 'Invalid JSON body.']];
        }

        $email = strtolower(trim((string) ($payload['email'] ?? '')));
        $password = (string) ($payload['password'] ?? '');

        $pdo = $this->db->pdo();
        $stmt = $pdo->prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?');
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if (!is_array($user) || !password_verify($password, (string) $user['password_hash'])) {
            return ['status' => 401, 'body' => ['error' => 'Invalid email or password.']];
        }

        $token = bin2hex(random_bytes(24));
        $pdo->prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)')
            ->execute([$token, (int) $user['id'], gmdate('c')]);

        return [
            'status' => 200,
            'body' => [
                'token' => $token,
                'user' => [
                    'id' => (int) $user['id'],
                    'name' => $user['name'],
                    'email' => $user['email'],
                    'role' => $user['role'],
                ],
            ],
        ];
    }

    /**
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleMe(array $headers): array
    {
        $user = $this->resolveSessionUser($headers);
        if ($user === null) {
            return ['status' => 401, 'body' => ['error' => 'Authentication required.']];
        }
        return ['status' => 200, 'body' => ['user' => $user]];
    }

    /**
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleLogout(array $headers): array
    {
        $token = $this->extractBearerToken($headers);
        if ($token !== null) {
            $this->db->pdo()->prepare('DELETE FROM sessions WHERE token = ?')->execute([$token]);
        }
        return ['status' => 200, 'body' => ['logged_out' => true]];
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleCatalogList(): array
    {
        $rows = $this->db->pdo()
            ->query('SELECT id, code, name, body_focus, clinical_goal, key_joints, recommended_reps FROM gesture_catalog ORDER BY id ASC')
            ->fetchAll();

        $items = array_map(
            static fn (array $r): array => [
                'id' => (int) $r['id'],
                'code' => (string) $r['code'],
                'name' => (string) $r['name'],
                'body_focus' => (string) $r['body_focus'],
                'clinical_goal' => (string) $r['clinical_goal'],
                'key_joints' => (string) $r['key_joints'],
                'recommended_reps' => (int) $r['recommended_reps'],
            ],
            $rows
        );

        return [
            'status' => 200,
            'body' => [
                'total' => count($items),
                'items' => $items,
            ],
        ];
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleCatalogDetail(int $gestureId): array
    {
        $stmt = $this->db->pdo()->prepare(
            'SELECT id, code, name, body_focus, clinical_goal, key_joints, recommended_reps FROM gesture_catalog WHERE id = ?'
        );
        $stmt->execute([$gestureId]);
        $row = $stmt->fetch();

        if (!is_array($row)) {
            return ['status' => 404, 'body' => ['error' => 'Gesture protocol not found.']];
        }

        $countStmt = $this->db->pdo()->prepare('SELECT COUNT(*) FROM predictions WHERE gesture_label = ?');
        $countStmt->execute([$gestureId]);
        $loggedRuns = (int) $countStmt->fetchColumn();

        return [
            'status' => 200,
            'body' => [
                'id' => (int) $row['id'],
                'code' => (string) $row['code'],
                'name' => (string) $row['name'],
                'body_focus' => (string) $row['body_focus'],
                'clinical_goal' => (string) $row['clinical_goal'],
                'key_joints' => (string) $row['key_joints'],
                'recommended_reps' => (int) $row['recommended_reps'],
                'logged_predictions' => $loggedRuns,
            ],
        ];
    }

    /**
     * @param callable(): array<string, mixed> $fetcher
     * @return array{status: int, body: array<string, mixed>}
     */
    private function proxyGet(callable $fetcher): array
    {
        try {
            return ['status' => 200, 'body' => $fetcher()];
        } catch (Throwable $err) {
            return ['status' => 502, 'body' => ['error' => $err->getMessage()]];
        }
    }

    /**
     * @param array<string, mixed>|null $payload
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handlePredict(?array $payload, array $headers): array
    {
        if ($payload === null) {
            return ['status' => 400, 'body' => ['error' => 'Send a JSON object containing features.']];
        }

        $saveToHistory = (bool) ($payload['save_to_history'] ?? true);
        $mlPayload = $payload;
        $mlPayload['save_to_history'] = false;

        try {
            $mlRes = $this->mlClient->predict($mlPayload);
        } catch (Throwable $err) {
            return ['status' => 502, 'body' => ['error' => $err->getMessage()]];
        }

        if ($mlRes['status'] >= 400) {
            return $mlRes;
        }

        $body = $mlRes['body'];
        $featureMap = isset($payload['features']) && is_array($payload['features']) ? $payload['features'] : $payload;
        $user = $this->resolveSessionUser($headers);

        if ($saveToHistory) {
            $this->persistPrediction($body, $featureMap, $user !== null ? (int) $user['id'] : null);
        }

        $body['orchestrated_by'] = 'php-backend';
        if ($user !== null) {
            $body['submitted_by'] = $user['email'];
        }

        return ['status' => 200, 'body' => $body];
    }

    /**
     * @param array<string, mixed>|null $payload
     * @param array<string, string> $headers
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handlePredictBatch(?array $payload, array $headers): array
    {
        if ($payload === null) {
            return ['status' => 400, 'body' => ['error' => 'Send a JSON object with samples or csv.']];
        }

        $saveToHistory = (bool) ($payload['save_to_history'] ?? true);
        $mlPayload = $payload;
        $mlPayload['save_to_history'] = false;

        try {
            $mlRes = $this->mlClient->predictBatch($mlPayload);
        } catch (Throwable $err) {
            return ['status' => 502, 'body' => ['error' => $err->getMessage()]];
        }

        if ($mlRes['status'] >= 400) {
            return $mlRes;
        }

        $body = $mlRes['body'];
        $user = $this->resolveSessionUser($headers);
        if ($saveToHistory && isset($body['results']) && is_array($body['results'])) {
            foreach ($body['results'] as $item) {
                if (is_array($item)) {
                    $this->persistPrediction($item, [], $user !== null ? (int) $user['id'] : null);
                }
            }
        }

        $body['orchestrated_by'] = 'php-backend';
        return ['status' => 200, 'body' => $body];
    }

    /**
     * @param array<string, mixed> $query
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleHistoryList(array $query): array
    {
        $pdo = $this->db->pdo();
        $allRows = $pdo->query('SELECT * FROM predictions ORDER BY created_at DESC LIMIT 250')->fetchAll();

        $total = count($allRows);
        $correctCount = 0;
        $confSum = 0.0;
        foreach ($allRows as $row) {
            if ((int) $row['prediction'] === 1) {
                $correctCount++;
            }
            $confSum += (float) $row['confidence'];
        }
        $avgConf = $total > 0 ? round($confSum / $total, 2) : 0.0;

        $resultFilter = isset($query['result']) ? (string) $query['result'] : null;
        $search = strtolower(trim((string) ($query['search'] ?? '')));
        $limit = isset($query['limit']) ? (int) $query['limit'] : 0;

        $items = [];
        foreach ($allRows as $row) {
            if (($resultFilter === '0' || $resultFilter === '1') && (int) $row['prediction'] !== (int) $resultFilter) {
                continue;
            }
            if ($search !== '') {
                $haystack = strtolower($row['sample_name'] . ' ' . $row['result'] . ' gesture ' . $row['gesture_label']);
                if (!str_contains($haystack, $search)) {
                    continue;
                }
            }

            $topFeatures = json_decode((string) $row['top_features_json'], true);
            $regionScores = json_decode((string) $row['region_scores_json'], true);
            $features = json_decode((string) $row['features_json'], true);

            $items[] = [
                'id' => (string) $row['id'],
                'created_at' => (string) $row['created_at'],
                'sample_name' => (string) $row['sample_name'],
                'gesture_label' => (int) $row['gesture_label'],
                'timestamp_s' => (float) $row['timestamp_s'],
                'prediction' => (int) $row['prediction'],
                'result' => (string) $row['result'],
                'confidence' => (float) $row['confidence'],
                'probability_correct' => (float) $row['probability_correct'],
                'probability_incorrect' => (float) $row['probability_incorrect'],
                'top_features' => is_array($topFeatures) ? $topFeatures : [],
                'region_scores' => is_array($regionScores) ? $regionScores : [],
                'features' => is_array($features) && $features !== [] ? $features : null,
            ];

            if ($limit > 0 && count($items) >= $limit) {
                break;
            }
        }

        return [
            'status' => 200,
            'body' => [
                'items' => $items,
                'stats' => [
                    'total' => $total,
                    'correct_count' => $correctCount,
                    'incorrect_count' => $total - $correctCount,
                    'avg_confidence' => $avgConf,
                ],
            ],
        ];
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleHistoryDelete(string $id): array
    {
        $pdo = $this->db->pdo();
        $stmt = $pdo->prepare('DELETE FROM predictions WHERE id = ?');
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            return ['status' => 404, 'body' => ['error' => 'History entry not found.']];
        }
        $remaining = (int) $pdo->query('SELECT COUNT(*) FROM predictions')->fetchColumn();
        return ['status' => 200, 'body' => ['deleted' => $id, 'remaining' => $remaining]];
    }

    /**
     * @return array{status: int, body: array<string, mixed>}
     */
    private function handleHistoryClear(): array
    {
        $this->db->pdo()->exec('DELETE FROM predictions');
        return ['status' => 200, 'body' => ['cleared' => true, 'remaining' => 0]];
    }

    /**
     * @param array<string, mixed> $result
     * @param array<string, mixed> $features
     */
    private function persistPrediction(array $result, array $features, ?int $userId): void
    {
        $stmt = $this->db->pdo()->prepare(
            'INSERT OR REPLACE INTO predictions (
                id, user_id, sample_name, gesture_label, timestamp_s, prediction,
                result, confidence, probability_correct, probability_incorrect,
                top_features_json, region_scores_json, features_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );

        $stmt->execute([
            (string) ($result['id'] ?? bin2hex(random_bytes(6))),
            $userId,
            (string) ($result['sample_name'] ?? 'Movement Sample'),
            (int) ($result['gesture_label'] ?? 0),
            (float) ($result['timestamp_s'] ?? 0.0),
            (int) ($result['prediction'] ?? 0),
            (string) ($result['result'] ?? 'Incorrect movement'),
            (float) ($result['confidence'] ?? 0.0),
            (float) ($result['probability_correct'] ?? 0.0),
            (float) ($result['probability_incorrect'] ?? 0.0),
            json_encode($result['top_features'] ?? [], JSON_THROW_ON_ERROR),
            json_encode($result['region_scores'] ?? [], JSON_THROW_ON_ERROR),
            json_encode($features, JSON_THROW_ON_ERROR),
            (string) ($result['created_at'] ?? gmdate('c')),
        ]);
    }

    /**
     * @param array<string, string> $headers
     * @return array<string, mixed>|null
     */
    private function resolveSessionUser(array $headers): ?array
    {
        $token = $this->extractBearerToken($headers);
        if ($token === null) {
            return null;
        }

        $stmt = $this->db->pdo()->prepare(
            'SELECT u.id, u.name, u.email, u.role
             FROM sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token = ?'
        );
        $stmt->execute([$token]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            return null;
        }

        return [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'email' => (string) $row['email'],
            'role' => (string) $row['role'],
        ];
    }

    /**
     * @param array<string, string> $headers
     */
    private function extractBearerToken(array $headers): ?string
    {
        foreach ($headers as $k => $v) {
            if (strtolower($k) === 'authorization' && preg_match('/^Bearer\s+(\S+)$/i', trim($v), $m) === 1) {
                return $m[1];
            }
        }
        return null;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function decodeJsonBody(string $rawBody): ?array
    {
        if (trim($rawBody) === '') {
            return null;
        }
        $decoded = json_decode($rawBody, true);
        return is_array($decoded) ? $decoded : null;
    }
}
