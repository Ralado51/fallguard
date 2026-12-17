#!/usr/bin/env bash
# FallGuard v1.2 — instala JDK 17 (Temurin), Android SDK command-line tools e Gradle 8.9
# FORA do repositório (padrão: ~/.local/fg-toolchain), para compilar android/ e wear/ no WSL.
#
# Uso:
#   bash android/scripts/install_toolchain_wsl.sh
#   # depois:
#   export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"
#   export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"
#   export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
#
# Idempotente na prática: cada etapa é pulada se o destino já existir.
# Não grava nada dentro do repositório e não contém segredos/chaves.
set -euo pipefail

TC="${FG_TOOLCHAIN_DIR:-$HOME/.local/fg-toolchain}"
DOWNLOADS="$TC/downloads"
JDK_DIR="$TC/jdk"
SDK_DIR="$TC/sdk"
GRADLE_DIR="$TC/gradle"

CMDLINE_TOOLS_ZIP="commandlinetools-linux-11076708_latest.zip"
CMDLINE_TOOLS_URL="https://dl.google.com/android/repository/$CMDLINE_TOOLS_ZIP"
GRADLE_VERSION="8.9"
GRADLE_URL="https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip"

command -v curl >/dev/null || { echo "ERRO: curl não encontrado" >&2; exit 1; }
command -v unzip >/dev/null || { echo "ERRO: unzip não encontrado" >&2; exit 1; }
command -v tar >/dev/null || { echo "ERRO: tar não encontrado" >&2; exit 1; }

mkdir -p "$DOWNLOADS" "$TC/gradle"

# 1) Temurin JDK 17 (Adoptium API redireciona para o tar.gz da release GA mais recente do 17)
if [ ! -x "$JDK_DIR/bin/java" ]; then
  echo "==> Baixando Temurin JDK 17"
  curl -fsSL "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse" \
    -o "$DOWNLOADS/jdk17.tar.gz"
  mkdir -p "$JDK_DIR"
  tar -xzf "$DOWNLOADS/jdk17.tar.gz" -C "$JDK_DIR" --strip-components=1
fi
export JAVA_HOME="$JDK_DIR"
export PATH="$JAVA_HOME/bin:$PATH"
echo "==> Java: $("$JAVA_HOME/bin/java" -version 2>&1 | head -1)"

# 2) Android SDK command-line tools
SDKMANAGER="$SDK_DIR/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SDKMANAGER" ]; then
  echo "==> Baixando Android command-line tools ($CMDLINE_TOOLS_ZIP)"
  curl -fsSL "$CMDLINE_TOOLS_URL" -o "$DOWNLOADS/$CMDLINE_TOOLS_ZIP"
  mkdir -p "$SDK_DIR/cmdline-tools/latest"
  tmp="$(mktemp -d)"
  unzip -q -o "$DOWNLOADS/$CMDLINE_TOOLS_ZIP" -d "$tmp"
  mv "$tmp/cmdline-tools/"* "$SDK_DIR/cmdline-tools/latest/"
  rm -rf "$tmp"
fi

export ANDROID_HOME="$SDK_DIR"
export ANDROID_SDK_ROOT="$SDK_DIR"

# 3) Licenças + pacotes usados por android/ (compileSdk 35) e wear/ (compileSdk 34)
if [ ! -d "$SDK_DIR/platforms/android-35" ] || [ ! -d "$SDK_DIR/platforms/android-34" ] \
   || [ ! -d "$SDK_DIR/build-tools/35.0.0" ] || [ ! -d "$SDK_DIR/build-tools/34.0.0" ] \
   || [ ! -x "$SDK_DIR/platform-tools/adb" ]; then
  echo "==> Aceitando licenças do Android SDK"
  yes | "$SDKMANAGER" --sdk_root="$SDK_DIR" --licenses >/dev/null
  echo "==> Instalando platform-tools, platforms 34/35 e build-tools 34.0.0/35.0.0"
  "$SDKMANAGER" --sdk_root="$SDK_DIR" \
    "platform-tools" \
    "platforms;android-35" "platforms;android-34" \
    "build-tools;35.0.0" "build-tools;34.0.0"
fi

# 4) Gradle 8.9 (o gradle-wrapper.jar não é versionado em android/ nem em wear/)
GRADLE_BIN="$GRADLE_DIR/gradle-${GRADLE_VERSION}/bin/gradle"
if [ ! -x "$GRADLE_BIN" ]; then
  echo "==> Baixando Gradle ${GRADLE_VERSION}"
  curl -fsSL "$GRADLE_URL" -o "$DOWNLOADS/gradle-${GRADLE_VERSION}-bin.zip"
  unzip -q -o "$DOWNLOADS/gradle-${GRADLE_VERSION}-bin.zip" -d "$GRADLE_DIR"
fi
echo "==> Gradle: $("$GRADLE_BIN" --version 2>&1 | grep -m1 '^Gradle ')"

cat <<EOF

Toolchain instalada em: $TC

Para compilar (a partir da raiz do repositório/worktree):
  export JAVA_HOME="$JDK_DIR"
  export ANDROID_HOME="$SDK_DIR"
  export ANDROID_SDK_ROOT="$SDK_DIR"
  export PATH="\$JAVA_HOME/bin:\$ANDROID_HOME/cmdline-tools/latest/bin:$GRADLE_DIR/gradle-${GRADLE_VERSION}/bin:\$PATH"

  # Android (compileSdk 35)
  gradle -p android assembleDebug testDebugUnitTest --no-daemon
  # Wear OS (compileSdk 34)
  gradle -p wear assembleDebug testDebugUnitTest --no-daemon

Os artefatos (APK, .gradle/, build/) ficam nos diretórios build/ ignorados pelo .gitignore
e NÃO devem ser versionados.
EOF
