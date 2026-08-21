<?php
/**
 * Приём заявки с формы: отправка в Telegram, на почту и запись в JSON-лог.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

function respond(bool $success, string $error = ''): void
{
    echo json_encode(['success' => $success, 'error' => $error], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    respond(false, 'Метод не поддерживается.');
}

// honeypot — если скрытое поле заполнено, это бот
if (!empty($_POST['website'])) {
    respond(true);
}

$name    = trim((string) ($_POST['name'] ?? ''));
$phone   = trim((string) ($_POST['phone'] ?? ''));
$comment = trim((string) ($_POST['comment'] ?? ''));

if ($name === '' || $phone === '') {
    http_response_code(422);
    respond(false, 'Заполните имя и телефон.');
}

$name    = strip_tags($name);
$phone   = strip_tags($phone);
$comment = strip_tags($comment);

if (mb_strlen($name) > 120 || mb_strlen($phone) > 40 || mb_strlen($comment) > 2000) {
    http_response_code(422);
    respond(false, 'Слишком длинное значение полей.');
}

// поле берётся из $_POST, обрезается и очищается от тегов; пусто, если отсутствует
$field = function (string $key, int $maxLength = 500) : string {
    $value = trim((string) ($_POST[$key] ?? ''));
    return mb_substr(strip_tags($value), 0, $maxLength);
};

$utm = [
    'utm_source'   => $field('utm_source', 100),
    'utm_medium'   => $field('utm_medium', 100),
    'utm_campaign' => $field('utm_campaign', 150),
    'utm_term'     => $field('utm_term', 150),
    'utm_content'  => $field('utm_content', 150),
];
$utm = array_filter($utm, fn($v) => $v !== '');

$referrer    = $field('referrer', 500);
$landingPage = $field('landing_page', 500);
$pageUrl     = $field('page_url', 500);

$config = require __DIR__ . '/config.php';

$source = array_filter($utm + [
    'referrer'     => $referrer,
    'landing_page' => $landingPage,
    'page_url'     => $pageUrl,
], fn($v) => $v !== '');

$entry = [
    'name'    => $name,
    'phone'   => $phone,
    'comment' => $comment,
    'date'    => date('Y-m-d H:i:s'),
    'ip'      => $_SERVER['REMOTE_ADDR'] ?? '',
] + $source;

$telegramOk = send_to_telegram($config['telegram'], $entry);
$mailOk     = send_to_mail($config['mail'], $entry);
$jsonOk     = save_to_json(__DIR__ . '/data/applications.json', $entry);

if ($telegramOk || $mailOk || $jsonOk) {
    respond(true);
}

http_response_code(500);
respond(false, 'Не удалось отправить заявку. Попробуйте позже или позвоните нам.');

/* ------------------------------------------------------------------ */

/**
 * Человекочитаемый блок про источник перехода: UTM-метки, если есть,
 * иначе сайт-источник (referrer), иначе прямой заход.
 */
function build_source_text(array $entry): string
{
    $utmLabels = [
        'utm_source'   => 'Источник (utm_source)',
        'utm_medium'   => 'Канал (utm_medium)',
        'utm_campaign' => 'Кампания (utm_campaign)',
        'utm_term'     => 'Ключ (utm_term)',
        'utm_content'  => 'Содержание (utm_content)',
    ];

    $lines = [];
    foreach ($utmLabels as $key => $label) {
        if (!empty($entry[$key])) {
            $lines[] = "{$label}: {$entry[$key]}";
        }
    }

    if (!$lines) {
        if (!empty($entry['referrer'])) {
            $lines[] = "Переход с сайта: {$entry['referrer']}";
        } else {
            $lines[] = 'Переход: прямой заход (без UTM и referrer)';
        }
    }

    if (!empty($entry['landing_page'])) {
        $lines[] = "Страница входа: {$entry['landing_page']}";
    }

    return implode("\n", $lines);
}

function send_to_telegram(array $cfg, array $entry): bool
{
    if (empty($cfg['token']) || empty($cfg['chat_id']) || strpos($cfg['token'], 'YOUR_') === 0) {
        return false;
    }

    $text = "🆕 Новая заявка с сайта Фанскул\n\n"
        . "Имя: {$entry['name']}\n"
        . "Телефон: {$entry['phone']}\n"
        . ($entry['comment'] !== '' ? "Комментарий: {$entry['comment']}\n" : '')
        . "Дата: {$entry['date']}\n"
        . "IP: {$entry['ip']}\n\n"
        . build_source_text($entry);

    $url = 'https://api.telegram.org/bot' . $cfg['token'] . '/sendMessage';

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => http_build_query([
            'chat_id' => $cfg['chat_id'],
            'text'    => $text,
        ]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 8,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);
    $response = curl_exec($ch);
    $ok = $response !== false && curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200;
    curl_close($ch);

    return $ok;
}

function send_to_mail(array $cfg, array $entry): bool
{
    if (empty($cfg['to'])) {
        return false;
    }

    $subject = '=?UTF-8?B?' . base64_encode($cfg['subject'] ?? 'Новая заявка с сайта') . '?=';

    $body = "Имя: {$entry['name']}\n"
        . "Телефон: {$entry['phone']}\n"
        . ($entry['comment'] !== '' ? "Комментарий: {$entry['comment']}\n" : '')
        . "Дата: {$entry['date']}\n"
        . "IP: {$entry['ip']}\n\n"
        . build_source_text($entry) . "\n";

    $headers = [
        'Content-Type: text/plain; charset=UTF-8',
        'From: Fanschool <' . ($cfg['from'] ?? 'noreply@localhost') . '>',
    ];

    return @mail($cfg['to'], $subject, $body, implode("\r\n", $headers));
}

function save_to_json(string $path, array $entry): bool
{
    $dir = dirname($path);
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }

    $fp = fopen($path, 'c+');
    if ($fp === false) {
        return false;
    }

    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        return false;
    }

    $size = filesize($path);
    $raw  = $size > 0 ? fread($fp, $size) : '';
    $data = json_decode((string) $raw, true);
    if (!is_array($data)) {
        $data = [];
    }

    $data[] = $entry;

    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);

    return true;
}
