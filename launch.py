#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
雅思口语语料系统 — 桌面启动器
用法：双击本文件，或终端运行 `python launch.py`
功能：在本地启动一个轻量 HTTP 服务并自动打开浏览器。
（也可直接双击 index.html 离线打开，数据保存在浏览器 localStorage 中）
"""
import http.server
import socketserver
import webbrowser
import os
import sys

PORT = 8765
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass  # 静默日志


def main():
    os.chdir(ROOT)
    try:
        httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    except OSError as e:
        print("端口 %d 被占用：%s" % (PORT, e))
        input("按回车退出…")
        sys.exit(1)

    url = "http://127.0.0.1:%d/index.html" % PORT
    print("雅思口语语料系统已启动：%s" % url)
    print("在浏览器中打开后请勿关闭本窗口；关闭即停止服务。")
    webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")


if __name__ == "__main__":
    main()
