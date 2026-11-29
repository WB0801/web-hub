"""Create a stage review ZIP from the project checkout and recorded evidence."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile


def git(root, *args):
    return subprocess.check_output(["git", *args], cwd=root)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("stage")
    parser.add_argument("--base", required=True, help="previous stage commit")
    parser.add_argument("--output", required=True)
    parser.add_argument("--prior-archive", type=Path,
                        help="reference unchanged large assets and fixtures from a verified prior ZIP")
    args = parser.parse_args()
    project = Path(__file__).resolve().parent.parent
    root = project.parent
    output = Path(args.output).resolve()
    if output.exists():
        raise SystemExit("Output already exists; use a new archive name.")
    tracked = git(root, "ls-files", "-z", "--", "shuttle-dynasty/").decode().split("\0")
    paths = [root / name for name in tracked if name]
    stage_number = "".join(c for c in args.stage if c.isdigit())
    artifact_dir = project / ".artifacts"
    if args.prior_archive:
        artifact_dir /= "stage" + stage_number
    for directory in [artifact_dir, project / "referee" / "neural-v1"]:
        paths.extend(p for p in directory.rglob("*") if p.is_file() and p.suffix.lower() != ".zip")
    paths = sorted(set(paths))
    entries = {p.relative_to(root).as_posix(): p.read_bytes() for p in paths}
    if args.prior_archive:
        referenced = {}
        with ZipFile(args.prior_archive) as prior:
            assert prior.testzip() is None
            manifest = dict(line.split("  ", 1)[::-1]
                            for line in prior.read("SHA256SUMS.txt").decode().splitlines())
            for name, data in list(entries.items()):
                asset = name.endswith((".png", ".webp")) or name.startswith("shuttle-dynasty/referee/neural-v1/")
                fixture = name.startswith("shuttle-dynasty/tests/fixtures/") and name.endswith(".gz")
                if asset or fixture:
                    checksum = hashlib.sha256(data).hexdigest()
                    if manifest.get(name) == checksum and hashlib.sha256(prior.read(name)).hexdigest() == checksum:
                        referenced[name] = checksum
                        del entries[name]
        entries["review/prior-archive.json"] = json.dumps({
            "archive": args.prior_archive.name,
            "sha256": hashlib.sha256(args.prior_archive.read_bytes()).hexdigest(),
            "files": referenced
        }, ensure_ascii=False, indent=2).encode()
    metadata = {
        "stage": args.stage,
        "head": git(root, "rev-parse", "HEAD").decode().strip(),
        "base": git(root, "rev-parse", args.base).decode().strip(),
        "branch": git(root, "branch", "--show-current").decode().strip(),
        "projectStatus": git(root, "status", "--porcelain", "--", "shuttle-dynasty/").decode(),
        "files": len(entries),
    }
    entries["review/commits.txt"] = git(root, "log", "--format=fuller", args.base + "..HEAD")
    entries["review/source-changes.patch"] = git(
        root, "diff", "--binary", args.base, "HEAD", "--", "shuttle-dynasty/"
    )
    entries["review/metadata.json"] = json.dumps(metadata, ensure_ascii=False, indent=2).encode()
    reference_note = ""
    if args.prior_archive:
        reference_note = (
            "未变动的大型输入见 review/prior-archive.json。按其中的相对路径从上一阶段 ZIP 补齐，"
            "或直接在指定 Git 基线上应用补丁。\n"
        )
    entries["阅读说明.md"] = (
        f"# 羽林之巅 {args.stage} 阶段审阅包\n\n"
        f"先读 shuttle-dynasty/docs/stage{stage_number}-report.md，再查看专项报告。\n"
        "包内有项目源码、文档、工具、实际测试日志、性能数据和截图。\n"
        f"{reference_note}"
        "review/ 提供提交信息、元数据和相对上一阶段的源码补丁。\n"
        "shuttle-dynasty/.artifacts/ 保留各次运行证据，具体命令与测量限制见报告。\n"
        "预览与复现步骤见 shuttle-dynasty/docs/testing.md。\n"
        "SHA256SUMS.txt 列出包内每项内容的摘要。\n"
    ).encode()
    entries["SHA256SUMS.txt"] = "".join(
        f"{hashlib.sha256(data).hexdigest()}  {name}\n" for name, data in sorted(entries.items())
    ).encode()
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "x", ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in entries.items():
            archive.writestr(name, data)
    with ZipFile(output) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == len(entries)
        for name, data in entries.items():
            assert hashlib.sha256(archive.read(name)).digest() == hashlib.sha256(data).digest()
    print(json.dumps({
        "archive": str(output), "entries": len(entries), "bytes": output.stat().st_size,
        "sha256": hashlib.sha256(output.read_bytes()).hexdigest()
    }, ensure_ascii=True))


if __name__ == "__main__":
    main()
