@echo off
title RutaLibre - Planificador de Viajes en Carro
echo Iniciando RutaLibre en http://localhost:5173 ...
echo Presiona Ctrl+C para detener el servidor.
echo.
start "" "http://localhost:5173"
npm.cmd run dev
pause
