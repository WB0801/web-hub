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
    args = parser.parse_args()
    project = Path(__file__).resolve().parent.parent
    root = project.parent
    output = Path(args.output).resolve()
    if output.exists():
        raise SystemExit("Output already exists; use a new archive name.")
    tracked = git(root, "ls-files", "-z", "--", "shuttle-dynasty/").decode().split("\0")
    paths = [root / name for name in tracked if name]
    for directory in [project / ".artifacts", project / "referee" / "neural-v1"]:
        paths.extend(p for p in directory.rglob("*") if p.is_file() and p.suffix.lower() != ".zip")
    paths = sorted(set(paths))
    entries = {p.relative_to(root).as_posix(): p.read_bytes() for p in paths}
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
    entries["阅读说明.md"] = (
        f"# 羽林之巅 {args.stage} 阶段审阅包\n\n"
        f"先读 shuttle-dynasty/docs/stage{''.join(c for c in args.stage if c.isdigit())}-report.md，再查看专项报告。\n"
        "本包含项目源码、文档、测试输入、工具、实际测试日志、性能数据和截图。\n"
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
