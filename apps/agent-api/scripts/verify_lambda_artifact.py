import sys
import zipfile
from pathlib import Path


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    artifact_path = repo_root / "dist" / "agent_api.zip"

    if not artifact_path.exists():
        print(f"ERROR: Lambda artifact not found at {artifact_path}")
        print("Build it with: ./scripts/build_lambda_zip.sh")
        return 2

    required_paths = [
        "agent_api/__init__.py",
        "agent_api/handlers/__init__.py",
        "agent_api/handlers/enrollment_tokens.py",
        "agent_api/handlers/devices_register.py",
        "agent_api/handlers/upload.py",
        "agent_api/handlers/upload_to_s3.py",
        "agent_api/handlers/heartbeat.py",
        "agent_api/handlers/heartbeat_processor.py",
    ]

    with zipfile.ZipFile(artifact_path) as zf:
        names = set(zf.namelist())

    missing = [p for p in required_paths if p not in names]

    bad_prefixes = ["venv/", ".venv/", "lambda_build/", ".lambda_build/"]
    found_bad_prefixes = sorted(
        {p for p in bad_prefixes if any(n.startswith(p) for n in names)}
    )

    has_nested_agent_api = any(n.startswith("agent_api/agent_api/") for n in names)
    has_src_prefix = any(n.startswith("src/agent_api/") for n in names)

    if missing or found_bad_prefixes or has_nested_agent_api or has_src_prefix:
        print(
            f"ERROR: dist/agent_api.zip does not look like a valid AWS Lambda code bundle: {artifact_path}"
        )

        if missing:
            print("\nMissing required files:")
            for p in missing:
                print(f"- {p}")

        if found_bad_prefixes:
            print(
                "\nUnexpected top-level prefixes (looks like a venv/build dir was zipped):"
            )
            for p in found_bad_prefixes:
                print(f"- {p}")

        if has_nested_agent_api:
            print("\nFound nested path prefix 'agent_api/agent_api/'.")
            print(
                "This usually means the copy step created a double-nested package directory."
            )

        if has_src_prefix:
            print("\nFound 'src/agent_api/' inside the zip.")
            print(
                "AWS Lambda expects the import root at the zip root (e.g. 'agent_api/...'), not 'src/...'."
            )

        print("\nFix: rebuild the artifact with: ./scripts/build_lambda_zip.sh")
        return 1

    print(f"OK: Lambda artifact looks valid: {artifact_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
