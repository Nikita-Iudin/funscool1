<?php
/**
 * Настройки формы заявки.
 * Заполните своими значениями перед публикацией сайта.
 */
return [
    'telegram' => [
        // Токен бота, полученный у @BotFather
        'token'   => 'YOUR_TELEGRAM_BOT_TOKEN',
        // ID чата/группы, куда слать заявки (узнать через @userinfobot)
        'chat_id' => 'YOUR_TELEGRAM_CHAT_ID',
    ],
    'mail' => [
        // Куда придут заявки
        'to'      => 'info@fanschool.ru',
        // От чьего имени отправлять (должен быть на вашем домене/хостинге)
        'from'    => 'noreply@fanschool.ru',
        'subject' => 'Новая заявка с сайта Фанскул',
    ],
];
