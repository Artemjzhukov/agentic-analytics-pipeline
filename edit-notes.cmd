@echo off
rem Двойной клик — открывает редактор заметок (data/shortlist.txt) в браузере.
rem Правки сохраняются кнопкой «Сохранить» или Ctrl+S. Терминал закрывать не нужно,
rem он работает в свёрнутом окне: он и есть сервер.
cd /d "%~dp0"
start "notes server" /min cmd /c node src\notes-server.mjs 7777 > data\notes-server.log 2>&1
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:7777
