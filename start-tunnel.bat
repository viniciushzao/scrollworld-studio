@echo off
title Cloudflare Tunnel - ScrollWorld Studio
echo ========================================================
echo  Iniciando Cloudflare Tunnel para localhost:3000...
echo ========================================================
echo.
echo Use o link publico gerado abaixo para acessar o site.
echo Pressione Ctrl+C para encerrar o tunel.
echo.
cloudflared tunnel --protocol http2 --url http://localhost:3000
pause
