# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Stage 0: perl-free git (avoids 100 MB of perl).
# ---------------------------------------------------------------------------
FROM debian:stable-slim AS git-builder
ENV DEBIAN_FRONTEND=noninteractive
RUN sed -i -e 's|http://deb.debian.org/debian-security|http://mirrors.ocf.berkeley.edu/debian-security|g' \
           -e 's|http://deb.debian.org/debian|http://mirrors.edge.kernel.org/debian|g' \
    /etc/apt/sources.list.d/debian.sources
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        build-essential ca-certificates curl \
        libcurl4-openssl-dev zlib1g-dev libexpat1-dev cargo \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*
RUN curl -fsSL https://github.com/git/git/archive/refs/tags/v2.55.0.tar.gz -o /tmp/git.tgz \
 && mkdir /src && tar -xzf /tmp/git.tgz -C /src --strip-components=1 && rm /tmp/git.tgz
RUN make -C /src -j"$(nproc)" prefix=/usr NO_PERL=1 NO_TCLTK=1 NO_GETTEXT=1 all
RUN make -C /src prefix=/usr NO_PERL=1 NO_TCLTK=1 NO_GETTEXT=1 NO_INSTALL_HARDLINKS=1 DESTDIR=/out install
RUN find /out -type f -name 'git*' -exec strip --strip-unneeded {} + 2>/dev/null; \
    rm -rf /out/usr/share/gitweb /out/usr/libexec/git-core/bin-wrappers \
           /out/usr/lib/systemd /out/usr/share/locale /out/usr/libexec/git-core/scalar \
 && rm -f /out/usr/libexec/git-core/git \
 && ln -s /usr/bin/git /out/usr/libexec/git-core/git

# Shared runtime for both image targets.
FROM debian:stable-slim AS core

ENV DEBIAN_FRONTEND=noninteractive \
    DISPLAY=:99 \
    RESOLUTION=1600x900 \
    LANG=C.UTF-8

RUN sed -i -e 's|http://deb.debian.org/debian-security|http://mirrors.ocf.berkeley.edu/debian-security|g' \
           -e 's|http://deb.debian.org/debian|http://mirrors.edge.kernel.org/debian|g' \
    /etc/apt/sources.list.d/debian.sources \
 && printf '%s\n' \
        'path-exclude=/usr/share/man/*' \
        'path-exclude=/usr/share/doc/*' \
        'path-include=/usr/share/doc/*/copyright' \
        'path-exclude=/usr/share/locale/*/LC_MESSAGES/*.mo' \
        'path-include=/usr/share/locale/en*/LC_MESSAGES/*.mo' \
        > /etc/dpkg/dpkg.cfg.d/01-desktop-size \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
        ca-certificates curl dbus-x11 fonts-dejavu-core imagemagick jwm nano \
        pcmanfm procps python3 ripgrep x11-utils x11vnc \
        xclip xdg-utils xdotool xterm xvfb \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*

# noVNC + websockify (stdlib wheel avoids numpy/BLAS).
RUN curl -fsSL https://github.com/novnc/noVNC/archive/refs/tags/v1.5.0.tar.gz -o /tmp/novnc.tgz \
 && tar -xzf /tmp/novnc.tgz -C /opt \
 && mv /opt/noVNC-1.5.0 /opt/novnc \
 && rm -rf /opt/novnc/tests /opt/novnc/docs /opt/novnc/utils \
 && curl -fsSL https://pypi.org/packages/py3/w/websockify/websockify-0.12.0-py3-none-any.whl -o /tmp/ws.whl \
 && python3 -c "import zipfile;zipfile.ZipFile('/tmp/ws.whl').extractall('/opt/websockify')" \
 && rm -rf /tmp/novnc.tgz /tmp/ws.whl

RUN printf '[Default Applications]\ninode/directory=pcmanfm.desktop;\n' > /etc/xdg/mimeapps.list \
 && printf '<JWM/>\n' > /etc/jwm/desktop-browser.xml \
 && update-alternatives --set x-terminal-emulator /usr/bin/xterm \
 && mkdir -p /workspace && chmod 777 /workspace

RUN printf '*faceName: DejaVu Sans Mono\n*faceSize: 11\n*saveLines: 4096\n*scrollBar: true\n*metaSendsEscape: true\n*background: #10121a\n*foreground: #d8dee9\n*cursorColor: #ffb454\n*color0: #10121a\n*color1: #e06c75\n*color2: #98c379\n*color3: #ffb454\n*color4: #61afef\n*color5: #c678dd\n*color6: #56b6c2\n' > /etc/X11/app-defaults/XTerm

WORKDIR /workspace

COPY --from=git-builder /out/usr/ /usr/
RUN printf '[init]\n\tdefaultBranch = main\n[safe]\n\tdirectory = *\n' > /etc/gitconfig \
 && git --version \
 && test -x /usr/libexec/git-core/git-remote-https \
 && test "$(ldd /usr/libexec/git-core/git-remote-https | grep -c 'not found')" -eq 0

COPY --chmod=755 entrypoint.sh /usr/local/bin/entrypoint.sh
COPY desktop/jwm.xml /etc/jwm/desktop.xml
COPY daemon/daemon.py /opt/daemon.py
COPY novnc/desktop.html /opt/novnc/desktop.html

EXPOSE 6080 8095

HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=30s \
  CMD curl -fsS http://127.0.0.1:6080/vnc.html >/dev/null && curl -fsS http://127.0.0.1:8095/api/health >/dev/null

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

# Default image for browser automation.
FROM core AS desktop

# Keep Debian's complete browser and software rendering dependencies.
ENV BROWSER=/usr/local/bin/chromium
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/* \
 && printf '#!/bin/sh\nexec /usr/bin/chromium --no-sandbox --disable-dev-shm-usage --no-first-run "$@"\n' > /usr/local/bin/chromium \
 && chmod +x /usr/local/bin/chromium \
 && ln -s /usr/local/bin/chromium /usr/local/bin/browser \
 && update-alternatives --install /usr/bin/x-www-browser x-www-browser /usr/local/bin/chromium 50 \
 && sed -i 's|^Exec=/usr/bin/chromium|Exec=/usr/local/bin/chromium|' /usr/share/applications/chromium.desktop \
 && printf 'x-scheme-handler/http=chromium.desktop;\nx-scheme-handler/https=chromium.desktop;\ntext/html=chromium.desktop;\napplication/xhtml+xml=chromium.desktop;\n' >> /etc/xdg/mimeapps.list \
 && printf '<JWM><Program label="Browser">chromium</Program></JWM>\n' > /etc/jwm/desktop-browser.xml
