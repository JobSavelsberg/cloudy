{
  description = "Cloudy dev shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

  outputs =
    { nixpkgs, ... }:
    let
      pkgs = import nixpkgs {
        system = "x86_64-linux";
        config = {
          allowUnfree = true;
          android_sdk.accept_license = true;
        };
      };

      # Versions from node_modules/react-native/gradle/libs.versions.toml;
      # bump these together with the Expo SDK.
      buildTools = "37.0.0";
      android = pkgs.androidenv.composeAndroidPackages {
        platformVersions = [ "37.0" ];
        # 36.0.0 is AGP's default, used by modules that don't set their own
        buildToolsVersions = [
          buildTools
          "36.0.0"
        ];
        includeNDK = true;
        ndkVersions = [ "27.1.12297006" ];
        cmakeVersions = [ "3.22.1" ];
        includeEmulator = false;
        includeSystemImages = false;
      };
      sdk = "${android.androidsdk}/libexec/android-sdk";
    in
    {
      devShells.x86_64-linux.default = pkgs.mkShell {
        # Same Node major as CI (.github/workflows); npm comes with it
        packages = [
          pkgs.nodejs_26
          pkgs.jdk17
          android.androidsdk # includes adb
          pkgs.maestro # UI tests in .maestro/
        ];
        ANDROID_HOME = sdk;
        ANDROID_SDK_ROOT = sdk;
        JAVA_HOME = pkgs.jdk17.home;
        # Gradle's own aapt2 download is a generic Linux binary that can't run on NixOS
        GRADLE_OPTS = "-Dorg.gradle.project.android.aapt2FromMavenOverride=${sdk}/build-tools/${buildTools}/aapt2";
      };
    };
}
