#!/bin/sh
# Run on the Mac and keep this terminal open. Password is prompted by SSH only.
set -eu
exec ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -L 127.0.0.1:3102:127.0.0.1:3101 root@8.153.176.48
