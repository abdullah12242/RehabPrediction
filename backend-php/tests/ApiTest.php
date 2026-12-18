<?php

declare(strict_types=1);

namespace RehabAI\Tests;

use PHPUnit\Framework\TestCase;
use RehabAI\Database;
use RehabAI\MlClientInterface;
use RehabAI\Router;

final class FakeMlClient implements MlClientInterface
{
    public function health(): array
    {
        return [
            'status' => 'running',
            'backend_ready' => true,
            'model' => 'XGBoost',
            'model_version' => '1.0',
            'task' => 'classification',
            'features_required' => 77,
            'trees' => 100,
        ];
    }

    public function features(): array
    {
        return [
            'total_features' => 77,
            'regions' => ['Metadata', 'Torso & Head'],
            'features' => [],
            'presets' => [],
        ];
    }

    public function insights(): array
    {
        return [
            'dataset' => ['records' => 104435, 'raw_columns' => 84, 'model_features' => 77],
            'metrics' => ['accuracy' => 99.82],
        ];
    }

    public function predict(array $payload): array
    {
        return [
            'status' => 200,
            'body' => [
                'id' => 'pred_test_1',
                'created_at' => '2026-12-18T00:00:00+00:00',
                'sample_name' => $payload['sample_name'] ?? 'Test Rep',
                'gesture_label' => 1,
                'timestamp_s' => 1.4,
                'prediction' => 1,
                'result' => 'Correct movement',
                'confidence' => 99.92,
                'probability_correct' => 99.92,
                'probability_incorrect' => 0.08,
                'top_features' => [],
                'region_scores' => [],
            ],
        ];
    }

    public function predictBatch(array $payload): array
    {
        return [
            'status' => 200,
            'body' => [
                'summary' => ['total' => 1, 'correct_count' => 1, 'incorrect_count' => 0, 'avg_confidence' => 99.92],
                'results' => [$this->predict($payload)['body']],
            ],
        ];
    }
}

final class ApiTest extends TestCase
{
    private Router $router;

    protected function setUp(): void
    {
        $db = new Database(':memory:');
        $this->router = new Router($db, new FakeMlClient());
    }

    public function testHealthAndCatalogEndpoints(): void
    {
        $health = $this->router->dispatch('GET', '/api/health');
        self::assertSame(200, $health['status']);
        self::assertTrue($health['body']['ml_service_connected']);
        self::assertSame(9, $health['body']['catalog_count']);

        $catalog = $this->router->dispatch('GET', '/api/catalog');
        self::assertSame(200, $catalog['status']);
        self::assertSame(9, $catalog['body']['total']);

        $detail = $this->router->dispatch('GET', '/api/catalog/4');
        self::assertSame(200, $detail['status']);
        self::assertSame('G-04', $detail['body']['code']);
    }

    public function testAuthRegistrationLoginAndSession(): void
    {
        $reg = $this->router->dispatch(
            'POST',
            '/api/auth/register',
            [],
            (string) json_encode(['name' => 'Dr. Ayesha', 'email' => 'ayesha@rehab.ai', 'password' => 'secret123'])
        );
        self::assertSame(201, $reg['status']);
        $token = (string) $reg['body']['token'];
        self::assertNotSame('', $token);

        $me = $this->router->dispatch('GET', '/api/auth/me', ['Authorization' => 'Bearer ' . $token]);
        self::assertSame(200, $me['status']);
        self::assertSame('ayesha@rehab.ai', $me['body']['user']['email']);

        $login = $this->router->dispatch(
            'POST',
            '/api/auth/login',
            [],
            (string) json_encode(['email' => 'ayesha@rehab.ai', 'password' => 'secret123'])
        );
        self::assertSame(200, $login['status']);
        self::assertArrayHasKey('token', $login['body']);
    }

    public function testPredictOrchestrationAndHistoryCrud(): void
    {
        $pred = $this->router->dispatch(
            'POST',
            '/api/predict',
            [],
            (string) json_encode(['sample_name' => 'PHPUnit Squat Rep', 'features' => ['gesture_label' => 4]])
        );
        self::assertSame(200, $pred['status']);
        self::assertSame('php-backend', $pred['body']['orchestrated_by']);

        $history = $this->router->dispatch('GET', '/api/history');
        self::assertSame(200, $history['status']);
        self::assertSame(1, $history['body']['stats']['total']);

        $del = $this->router->dispatch('DELETE', '/api/history/pred_test_1');
        self::assertSame(200, $del['status']);
        self::assertSame(0, $del['body']['remaining']);
    }
}
