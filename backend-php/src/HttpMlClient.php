<?php

declare(strict_types=1);

namespace RehabAI;

use RuntimeException;

final class HttpMlClient implements MlClientInterface
{
    private string $baseUrl;

    public function __construct(?string $baseUrl = null)
    {
        $resolved = $baseUrl ?? (getenv('ML_SERVICE_URL') ?: 'http://127.0.0.1:5000');
        $this->baseUrl = rtrim($resolved, '/');
    }

    /**
     * @return array<string, mixed>
     */
    public function health(): array
    {
        $res = $this->request('GET', '/health');
        if ($res['status'] >= 400) {
            throw new RuntimeException('ML service health check failed.');
        }
        return $res['body'];
    }

    /**
     * @return array<string, mixed>
     */
    public function features(): array
    {
        $res = $this->request('GET', '/features');
        if ($res['status'] >= 400) {
            throw new RuntimeException('Failed to fetch features from ML service.');
        }
        return $res['body'];
    }

    /**
     * @return array<string, mixed>
     */
    public function insights(): array
    {
        $res = $this->request('GET', '/insights');
        if ($res['status'] >= 400) {
            throw new RuntimeException('Failed to fetch insights from ML service.');
        }
        return $res['body'];
    }

    /**
     * @param array<string, mixed> $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    public function predict(array $payload): array
    {
        return $this->request('POST', '/predict', $payload);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    public function predictBatch(array $payload): array
    {
        return $this->request('POST', '/predict/batch', $payload);
    }

    /**
     * @param array<string, mixed>|null $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    private function request(string $method, string $path, ?array $payload = null): array
    {
        $ch = curl_init($this->baseUrl . $path);
        if ($ch === false) {
            throw new RuntimeException('Unable to initialize HTTP client.');
        }

        $headers = ['Accept: application/json'];
        $options = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 20,
        ];

        if ($payload !== null) {
            $json = json_encode($payload, JSON_THROW_ON_ERROR);
            $headers[] = 'Content-Type: application/json';
            $options[CURLOPT_POSTFIELDS] = $json;
        }

        $options[CURLOPT_HTTPHEADER] = $headers;
        curl_setopt_array($ch, $options);

        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        curl_close($ch);

        if (!is_string($raw) || $status === 0) {
            throw new RuntimeException('ML service unreachable: ' . ($error !== '' ? $error : 'connection failed'));
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            throw new RuntimeException('Invalid JSON returned by ML service.');
        }

        return [
            'status' => $status,
            'body' => $decoded,
        ];
    }
}
