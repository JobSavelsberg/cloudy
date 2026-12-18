{
  description = "Cloudy dev shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

  outputs =
    { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
    in
    {
      devShells.x86_64-linux.default = pkgs.mkShell {
        # Same major version as CI (.github/workflows); npm comes with it
        packages = [ pkgs.nodejs_26 ];
      };
    };
}
