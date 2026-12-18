<?php

declare(strict_types=1);

namespace RehabAI;

interface MlClientInterface
{
    /**
     * @return array<string, mixed>
     */
    public function health(): array;

    /**
     * @return array<string, mixed>
     */
    public function features(): array;

    /**
     * @return array<string, mixed>
     */
    public function insights(): array;

    /**
     * @param array<string, mixed> $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    public function predict(array $payload): array;

    /**
     * @param array<string, mixed> $payload
     * @return array{status: int, body: array<string, mixed>}
     */
    public function predictBatch(array $payload): array;
}
