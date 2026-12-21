# Windows builds, releases and antivirus reports

## Build and publication flow

- A push to `dev` runs frontend tests/build, `go test ./...`, `go vet ./...` and a production Wails Windows amd64 build. The Actions artifact contains the distributable ZIP, SHA-256 sidecar and build metadata, and is retained for 14 days for squad testing.
- A `vMAJOR.MINOR.PATCH` tag runs the same gates against the tagged commit. Release tags must point to a commit already in `main`. After all checks pass, Actions creates a **draft** GitHub Release with those exact tested assets. A maintainer reviews the files and publishes the draft manually.
- Publishing a stable GitHub Release can trigger the separate Winget workflow. `WINGET_TOKEN` is only for that submission; it is not needed to build or publish GitHub Release assets. GitHub's built-in token has read access during build and write access only in the draft-release job.
- The ZIP has a SHA-256 file and a GitHub artifact attestation for provenance. These establish which source and workflow produced a file; they do not certify that a file is malware-free.
- No code-signing credential is configured. Builds remain unsigned until the owner chooses and provisions a consistent trusted signing identity. Do not add certificate files or passwords to Git, Actions artifacts, or logs.

For a downloaded ZIP, verify the sidecar before extracting:

```powershell
Get-FileHash .\TarkovSquadCompanion_windows_amd64.zip -Algorithm SHA256
Get-Content .\TarkovSquadCompanion_windows_amd64.zip.sha256
```

## Triage for antivirus and reputation warnings

1. Record the exact file name, SHA-256, product version, detection vendor/name, analysis date and source URL. Make sure the hash matches the exact EXE from the release being investigated; renaming a file does not change its hash.
2. Distinguish a Microsoft Defender Antivirus detection from SmartScreen/Smart App Control and from a VirusTotal report. VirusTotal aggregates independent vendor results; it does not make the detection or remove a vendor's result.
3. If one VirusTotal engine flags a build, submit that exact sample to the detecting vendor using its false-positive process, then request a new analysis after the vendor responds. If Microsoft Defender itself names the file as malware, submit the exact file through [Microsoft Security Intelligence file submission](https://www.microsoft.com/wdsi/filesubmission).
4. Never add broad Defender exclusions or tell testers to disable protection while the detection is unexplained. Preserve the report and vendor response with the build metadata.
5. For SmartScreen reputation warnings on an unsigned EXE, consistent signing with a trusted publisher can improve publisher reputation over time, but it is not an instant bypass and does not override a real antivirus detection. Consider Microsoft Artifact Signing or another trusted signing certificate after reviewing identity requirements and cost.

Useful references: [VirusTotal false-positive guidance](https://docs.virustotal.com/docs/false-positive), [Microsoft SmartScreen reputation for Windows app developers](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation), and [GitHub artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations).
