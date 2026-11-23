@echo off
title Cloudflare Named Tunnel
echo ========================================================
echo  Instalacao e Execucao de Tunel Cloudflare com Token
echo ========================================================
echo.
set /p TOKEN="Cole o TOKEN do Cloudflare Tunnel gerado no painel: "
if "%TOKEN%"=="" (
    echo Nenhum token inserido. Operacao cancelada.
    pause
    exit /b 1
)
echo Instalando servico cloudflared...
cloudflared service install %TOKEN%
echo Iniciando servico...
net start cloudflared
echo Concluido. O tunel agora roda em segundo plano.
pause
