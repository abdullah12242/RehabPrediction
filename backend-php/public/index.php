<?php

declare(strict_types=1);

require_once __DIR__ . '/../vendor/autoload.php';

use RehabAI\Database;
use RehabAI\HttpMlClient;
use RehabAI\Router;

$allowedOrigin = getenv('CORS_ORIGIN') ?: '*';
header('Access-Control-Allow-Origin: ' . $allowedOrigin);
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json; charset=utf-8');

$dbPath = getenv('PHP_DB_PATH') ?: (__DIR__ . '/../storage/rehab.sqlite');
$db = new Database($dbPath);
$mlClient = new HttpMlClient();
$router = new Router($db, $mlClient);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$requestUri = $_SERVER['REQUEST_URI'] ?? '/';
$path = (string) (parse_url($requestUri, PHP_URL_PATH) ?: '/');
$rawBody = file_get_contents('php://input');
$rawBodyStr = is_string($rawBody) ? $rawBody : '';

/** @var array<string, string> $headers */
$headers = [];
if (function_exists('getallheaders')) {
    foreach (getallheaders() as $key => $val) {
        $headers[(string) $key] = (string) $val;
    }
} elseif (isset($_SERVER['HTTP_AUTHORIZATION'])) {
    $headers['Authorization'] = (string) $_SERVER['HTTP_AUTHORIZATION'];
}

$response = $router->dispatch($method, $path, $headers, $rawBodyStr, $_GET);
http_response_code($response['status']);
if ($response['status'] !== 204) {
    echo json_encode($response['body'], JSON_UNESCAPED_SLASHES);
}
