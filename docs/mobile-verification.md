# Проверка мобильной Sonara

## iOS 26 с Linux

В GitHub Actions откройте **iOS 26 preview**, запустите **Run workflow** и скачайте
артефакт **sonara-ios26**. Workflow собирает приложение и снимает домашний экран
на симуляторе iPhone в macOS. Нужен коммит с workflow на основной ветке GitHub.
Сборка для скриншота не получает приватные настройки сервера.

На Mac можно выполнить `pnpm exec vite build`, затем `pnpm exec cap sync ios`,
открыть `ios/App/App.xcodeproj` и выбрать iPhone с iOS 26. Тактильный отклик
проверяется на физическом iPhone или Android-устройстве.

## CarPlay

Для тестовой подписи нужен App ID с одобренной Apple возможностью CarPlay Audio.
В конфигурации Xcode с подходящим provisioning profile укажите
`CODE_SIGN_ENTITLEMENTS=App/CarPlay.entitlements`. Откройте Sonara на iPhone,
загрузите медиатеку и подключите CarPlay. Проверьте очередь, избранное, недавнее,
открытие Now Playing, паузу, переход к следующему треку и перемотку.

## Android Auto на Linux

Установите **Android Auto Desktop Head Unit Emulator** через Android Studio SDK
Manager. Установите APK на Android-телефон и подключите его к DHU согласно
[документации Google](https://developer.android.com/training/cars/testing/dhu).

Сначала откройте Sonara и запустите трек. Проверьте очередь, избранное, недавнее,
выбор трека, голосовой поиск и команды воспроизведения. Переподключите DHU и
проверьте, что списки отображаются. Проигрывание зависит от запущенного
веб-плеера Sonara. На холодном старте Android может блокировать фоновое открытие
приложения. В этом случае откройте Sonara на телефоне перед началом поездки.
