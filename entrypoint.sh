#!/usr/bin/env bash
set -e

export DISPLAY="${DISPLAY:-:99}"
export RESOLUTION="${RESOLUTION:-1600x900}"

# Only the daemon needs the API credential. Keep it out of desktop apps.
api_token="${DESKTOP_TOKEN:-}"
vnc_password="${DESKTOP_VNC_PASSWORD:-}"
unset DESKTOP_TOKEN DESKTOP_VNC_PASSWORD

mkdir -p /workspace

DISPLAY_NUM="${DISPLAY#:}"
DISPLAY_NUM="${DISPLAY_NUM%%.*}"
if [ -n "${DISPLAY_NUM}" ]; then
    if [ -e "/tmp/.X${DISPLAY_NUM}-lock" ] || [ -e "/tmp/.X11-unix/X${DISPLAY_NUM}" ]; then
        echo "[entrypoint] Clearing stale X locks for display ${DISPLAY}"
        rm -f "/tmp/.X${DISPLAY_NUM}-lock" "/tmp/.X11-unix/X${DISPLAY_NUM}"
    fi
fi

echo "[entrypoint] Starting Xvfb on ${DISPLAY} (${RESOLUTION})"
Xvfb "${DISPLAY}" -screen 0 "${RESOLUTION}x24" -nolisten tcp &
XVFB_PID=$!

for _ in $(seq 1 300); do
    if xdpyinfo -display "${DISPLAY}" >/dev/null 2>&1; then
        break
    fi
    if ! kill -0 "${XVFB_PID}" 2>/dev/null; then
        echo "[entrypoint] FATAL: Xvfb exited while starting up on ${DISPLAY}" >&2
        exit 1
    fi
    sleep 0.1
done

if ! xdpyinfo -display "${DISPLAY}" >/dev/null 2>&1; then
    echo "[entrypoint] FATAL: ${DISPLAY} never came up after 30s" >&2
    exit 1
fi

echo "[entrypoint] Starting JWM"
jwm -f /etc/jwm/desktop.xml &
JWM_PID=$!

wm_ready() {
    xprop -root _NET_SUPPORTING_WM_CHECK 2>/dev/null | grep -q 'window id #'
}
for _ in $(seq 1 100); do
    if wm_ready; then
        break
    fi
    if ! kill -0 "${JWM_PID}" 2>/dev/null; then
        echo "[entrypoint] FATAL: JWM exited during startup" >&2
        exit 1
    fi
    sleep 0.05
done
if ! wm_ready; then
    echo "[entrypoint] FATAL: JWM did not register as the window manager" >&2
    exit 1
fi

echo "[entrypoint] Starting x11vnc on 5900"
vnc_auth=(-nopw)
web_listen=6080
if [ -n "${vnc_password}" ]; then
    if [[ ! ${vnc_password} =~ ^[A-Za-z0-9+-]{8}$ ]]; then
        echo "[entrypoint] DESKTOP_VNC_PASSWORD must contain eight letters, digits, plus signs or hyphens" >&2
        exit 1
    fi
    password_file=$(mktemp)
    printf '%s\n' "${vnc_password}" > "${password_file}"
    vnc_auth=(-passwdfile "rm:${password_file}")
elif [ -n "${api_token}" ]; then
    # Keep an unauthenticated viewer from bypassing the token-protected API.
    web_listen=127.0.0.1:6080
fi
x11vnc -localhost -forever -shared "${vnc_auth[@]}" -display "${DISPLAY}" >/var/log/x11vnc.log 2>&1 &
X11VNC_PID=$!

echo "[entrypoint] Starting noVNC on 6080"
(cd /opt/websockify && python3 -m websockify --web /opt/novnc "${web_listen}" 127.0.0.1:5900) &
WEBSOCKIFY_PID=$!

echo "[entrypoint] Starting HTTP API on 8095"
DESKTOP_TOKEN="${api_token}" python3 /opt/daemon.py &
API_PID=$!

cleanup() {
    kill "${API_PID}" "${WEBSOCKIFY_PID}" "${X11VNC_PID}" "${JWM_PID}" "${XVFB_PID}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[entrypoint] Ready at http://localhost:6080/vnc.html"

while :; do
    for entry in "Xvfb:${XVFB_PID}" "JWM:${JWM_PID}" \
                 "x11vnc:${X11VNC_PID}" "noVNC:${WEBSOCKIFY_PID}" "api:${API_PID}"; do
        if ! kill -0 "${entry#*:}" 2>/dev/null; then
            echo "[entrypoint] ${entry%%:*} exited — shutting down for a clean restart" >&2
            exit 1
        fi
    done
    sleep 5
done
