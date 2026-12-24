# Как выложить p2coder на GitHub

Пошаговая инструкция для Windows/PowerShell. Локальная папка репозитория:
`D:\build-your-own-x-master\p2coder`.

Сейчас репозиторий уже инициализирован: ветка `main`, начальный коммит
`6a58481 feat: initial p2coder 1.0.0`, рабочее дерево чистое. Удалённый
репозиторий (`origin`) пока не настроен.

## Что понадобится

- аккаунт GitHub;
- установленный Git для Windows;
- терминал PowerShell;
- браузер для входа в GitHub и подтверждения входа при первом `git push`.

## Шаг 1. Проверьте локальный репозиторий

Откройте PowerShell и выполните:

```powershell
cd D:\build-your-own-x-master\p2coder
git status
git log -1 --oneline
```

Ожидаемый результат: ветка `main`, сообщение
`6a58481 feat: initial p2coder 1.0.0`, нет незакоммиченных изменений.

### Если хотите, чтобы коммит был от вашего имени

Сейчас автор коммита — `p2coder contributors`. Это можно исправить до
отправки на GitHub:

```powershell
git config user.name "Ваше Имя"
git config user.email "ваш-email-из-настроек-GitHub"
git commit --amend --reset-author --no-edit
```

Email можно взять в GitHub: **Settings → Emails**, в том числе
`noreply`-адрес GitHub.

## Шаг 2. Создайте пустой репозиторий на GitHub

1. Откройте <https://github.com/new>.
2. В поле **Repository name** введите `p2coder`.
3. Выберите владельца и видимость: **Public** или **Private**.
4. Описание, например:
   `Pause, resume, and cancel tasks in DeepSeek Harness Web`.
5. **Не включайте** «Add a README file», «Add .gitignore» и «Choose a license»:
   репозиторий должен быть пустым, потому что файлы уже есть локально.
6. Нажмите **Create repository**.
7. Скопируйте HTTPS-адрес нового репозитория:
   `https://github.com/ВАШ_ЛОГИН/p2coder.git`.

## Шаг 3. Подключите GitHub и отправьте ветку `main`

В том же PowerShell, находясь в папке `p2coder`:

```powershell
git remote add origin https://github.com/ВАШ_ЛОГИН/p2coder.git
git remote -v
git push -u origin main
```

Замените `ВАШ_ЛОГИН` на свой логин GitHub. После `git remote -v` должны
показаться две строки: `origin` для `fetch` и для `push`.

При первом `git push` Git Credential Manager может открыть браузер и
попросить войти в GitHub и разрешить доступ. Подтвердите вход.

> Обычный пароль от аккаунта GitHub для HTTPS-отправки не подходит. Если
> терминал просит пароль, используйте Personal Access Token (PAT):
> **GitHub → Settings → Developer settings → Personal access tokens →
> Tokens (classic) → Generate new token (classic)**. Для отправки нужны
> scopes `repo` и `workflow`. Введите токен вместо пароля. Не сохраняйте
> токен в файлах репозитория и никому его не передавайте.

Если вы уже настроили `origin` раньше, вместо `git remote add` выполните:

```powershell
git remote set-url origin https://github.com/ВАШ_ЛОГИН/p2coder.git
```

После успешной отправки обновите страницу репозитория на GitHub. Ветка по
умолчанию должна называться `main`, а файлы — появиться в корне.

## Шаг 4. Проверьте, что GitHub всё увидел

На странице репозитория:

1. Открывается `README.md` с описанием и картинкой.
2. Справа отображается лицензия **MIT**.
3. Вкладка **Actions** показывает запуск workflow **CI**.
4. Дождитесь зелёной галочки. Workflow проверяет Node 20 и 22 на Ubuntu и
   Windows командами из `npm test`.
5. Вкладка **Issues → New issue** предлагает формы Bug report и Feature request.

Если CI упал, откройте запуск, раскройте неуспешный шаг и посмотрите лог.
Локально тот же набор тестов проверяется командами:

```powershell
npm test
```

или, если `npm` не установлен:

```powershell
node test\p2coder.test.mjs
node test\package.test.mjs
```

## Шаг 5. Добавьте ссылки на репозиторий в `package.json` (рекомендуется)

В `package.json` на верхнем уровне добавьте поля:

```json
"homepage": "https://github.com/ВАШ_ЛОГИН/p2coder#readme",
"bugs": {
  "url": "https://github.com/ВАШ_ЛОГИН/p2coder/issues"
},
"repository": {
  "type": "git",
  "url": "https://github.com/ВАШ_ЛОГИН/p2coder.git"
},
```

Замените `ВАШ_ЛОГИН` на свой логин. Затем проверьте и отправьте изменение:

```powershell
npm test
git diff -- package.json
git add package.json
git commit -m "chore: add repository metadata"
git push
```

Если `npm` недоступен, запустите два теста через `node`, как показано в шаге 4.

## Шаг 6. Опубликуйте релиз v1.0.0

### Вариант через сайт GitHub

1. Откройте репозиторий → **Releases → Draft a new release**.
2. В поле **Choose a tag** введите `v1.0.0` и выберите
   **Create new tag: v1.0.0 on publish**.
3. Убедитесь, что целевая ветка — `main`.
4. Заголовок: `p2coder v1.0.0`.
5. Описание скопируйте из раздела `[1.0.0]` файла `CHANGELOG.md`.
6. Нажмите **Publish release**.

### Вариант через Git

```powershell
git tag -a v1.0.0 -m "p2coder 1.0.0"
git push origin v1.0.0
```

После этого создайте Release для появившегося тега на вкладке **Releases**.

## Шаг 7. Финальная проверка

- [ ] На главной странице репозитория видны README, лицензия MIT и скриншот.
- [ ] Ветка по умолчанию — `main`.
- [ ] Actions workflow **CI** завершён зелёной галочкой.
- [ ] В `package.json` нет placeholder-текста `ВАШ_ЛОГИН` или `OWNER`.
- [ ] Опубликован Release `v1.0.0`.
- [ ] В репозиторий не попали `~/.dsh/task-control`, логи, токены и личные данные.
- [ ] При необходимости заполнены поля **About**: описание и topics
      `deepseek-harness`, `dsh`, `dsh-plugin`, `pause`, `resume`, `task-control`.

## Если что-то пошло не так

| Сообщение | Что сделать |
|---|---|
| `fatal: not a git repository` | Перейдите в папку: `cd D:\build-your-own-x-master\p2coder`. |
| `remote origin already exists` | Выполните `git remote set-url origin <URL>` или `git remote -v` и проверьте адрес. |
| `Could not read from remote repository` / `Permission denied` | Проверьте URL и вход в GitHub. Для HTTPS используйте Git Credential Manager или PAT; для SSH — ключ, добавленный в GitHub. |
| `Support for password authentication was removed` | Обычный пароль не подходит: создайте PAT (scopes `repo`, `workflow`) или войдите через браузер. |
| `Updates were rejected because the remote contains work...` | В новом репозитории всё ещё есть README/лицензия. Удалите пустой репозиторий на GitHub, создайте его заново пустым и повторите `git push -u origin main`. Не используйте `--force` без понимания последствий. |
| `refusing to allow ... workflow` | У PAT нет права на изменение workflows. Создайте токен со scope `workflow` (или classic PAT со scope `repo`). |
| `'git' is not recognized` | Установите Git для Windows и откройте новое окно PowerShell. |
| `'node' or 'npm' is not recognized` | Установите Node.js 20+ или запускайте тесты из терминала, где Node добавлен в `PATH`. Для работы самого плагина Node не требуется. |
| CI не запустился | Проверьте, что файл `.github/workflows/ci.yml` есть в ветке `main`; во вкладке **Actions** включите workflow, если он был отключён. |

## Необязательно: через GitHub CLI

Если установлен и авторизован `gh`, можно создать репозиторий одной командой
из папки `p2coder`:

```powershell
gh repo create p2coder --public --source=. --remote=origin --push
```

Но проще и надёжнее сначала создать пустой репозиторий через сайт, как описано
в шаге 2.
