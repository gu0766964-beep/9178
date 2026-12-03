#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把《签名密钥保管文档.md》生成 .docx（含中文字体、代码块、表格）。

输入 docs/keystore/签名密钥保管文档.md，输出 docs/keystore/签名密钥保管文档.docx
运行：python3 tools/make_keystore_doc.py
"""
import os
import re

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Cm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCDIR = os.path.join(ROOT, 'docs', 'keystore')
MD = os.path.join(DOCDIR, '签名密钥保管文档.md')
OUT = os.path.join(DOCDIR, '签名密钥保管文档.docx')

BODY_FONT = 'Microsoft YaHei'
MONO_FONT = 'Consolas'
ACCENT = RGBColor(0xC0, 0x39, 0x2B)   # 警示红
DIM = RGBColor(0x60, 0x60, 0x60)


def set_cjk(run, name):
    """中文字形必须同时设 w:eastAsia，否则 Word 会退回默认字体。"""
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = OxmlElement('w:rFonts')
        rpr.append(rfonts)
    for attr in ('w:ascii', 'w:hAnsi', 'w:eastAsia', 'w:cs'):
        rfonts.set(qn(attr), name)


def shade(paragraph_or_cell, hex_fill):
    el = paragraph_or_cell._element
    pr = el.find(qn('w:tcPr')) if el.tag.endswith('tc') else el.find(qn('w:pPr'))
    if pr is None:
        pr = OxmlElement('w:pPr' if not el.tag.endswith('tc') else 'w:tcPr')
        el.append(pr)
    sh = OxmlElement('w:shd')
    sh.set(qn('w:val'), 'clear')
    sh.set(qn('w:color'), 'auto')
    sh.set(qn('w:fill'), hex_fill)
    pr.append(sh)


def add_code(doc, text):
    for line in text.rstrip('\n').split('\n'):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.left_indent = Cm(0.4)
        r = p.add_run(line if line else ' ')
        r.font.size = Pt(9)
        set_cjk(r, MONO_FONT)
        r.font.color.rgb = RGBColor(0x1A, 0x1A, 0x1A)
        shade(p, 'F2F4F6')


def add_inline(paragraph, text):
    """处理 **粗体** 与 `代码`。"""
    for seg in re.split(r'(\*\*[^*]+\*\*|`[^`]+`)', text):
        if not seg:
            continue
        if seg.startswith('**') and seg.endswith('**'):
            r = paragraph.add_run(seg[2:-2])
            r.bold = True
            set_cjk(r, BODY_FONT)
        elif seg.startswith('`') and seg.endswith('`'):
            r = paragraph.add_run(seg[1:-1])
            r.font.size = Pt(10)
            set_cjk(r, MONO_FONT)
            shade_para_run(paragraph, r)
        else:
            r = paragraph.add_run(seg)
            set_cjk(r, BODY_FONT)


def shade_para_run(paragraph, run):
    rpr = run._element.get_or_add_rPr()
    sh = OxmlElement('w:shd')
    sh.set(qn('w:val'), 'clear')
    sh.set(qn('w:color'), 'auto')
    sh.set(qn('w:fill'), 'F2F4F6')
    rpr.append(sh)


def build():
    doc = Document()

    # 正文默认字体
    style = doc.styles['Normal']
    style.font.name = BODY_FONT
    style.font.size = Pt(10.5)
    style.element.rPr.rFonts.set(qn('w:eastAsia'), BODY_FONT)

    sec = doc.sections[0]
    sec.left_margin = Cm(2.2)
    sec.right_margin = Cm(2.2)
    sec.top_margin = Cm(2.0)
    sec.bottom_margin = Cm(2.0)

    lines = open(MD, encoding='utf-8').read().split('\n')
    # 跳过 markdown 的 H1：标题已在上面单独排过，避免重复
    while lines and not lines[0].strip():
        lines.pop(0)
    if lines and lines[0].startswith('# '):
        lines.pop(0)
    i = 0

    # 标题
    t = doc.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = t.add_run('无尽割草 · 签名密钥保管文档')
    r.bold = True
    r.font.size = Pt(20)
    set_cjk(r, BODY_FONT)
    t.paragraph_format.space_after = Pt(4)

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = sub.add_run('机密文件 · 请与密码管理器 / 纸质备份分开存放')
    r.font.size = Pt(9)
    r.font.color.rgb = ACCENT
    set_cjk(r, BODY_FONT)
    sub.paragraph_format.space_after = Pt(14)

    while i < len(lines):
        line = lines[i]

        # 代码块
        if line.strip().startswith('```'):
            i += 1
            buf = []
            while i < len(lines) and not lines[i].strip().startswith('```'):
                buf.append(lines[i])
                i += 1
            i += 1
            add_code(doc, '\n'.join(buf))
            doc.add_paragraph().paragraph_format.space_after = Pt(2)
            continue

        # 表格
        if line.strip().startswith('|') and i + 1 < len(lines) and re.match(r'^\s*\|[\s:\-|]+\|\s*$', lines[i + 1]):
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                cells = [c.strip() for c in lines[i].strip().strip('|').split('|')]
                rows.append(cells)
                i += 1
            header, body = rows[0], [r for r in rows[2:]]
            ncol = len(header)
            table = doc.add_table(rows=1, cols=ncol)
            table.style = 'Table Grid'
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            for j, h in enumerate(header):
                cell = table.rows[0].cells[j]
                cell.text = ''
                p = cell.paragraphs[0]
                rr = p.add_run(h.replace('**', ''))
                rr.bold = True
                rr.font.size = Pt(9.5)
                set_cjk(rr, BODY_FONT)
                shade(cell, 'E8EBEF')
            for row in body:
                cells = table.add_row().cells
                for j in range(ncol):
                    txt = row[j] if j < len(row) else ''
                    cells[j].text = ''
                    p = cells[j].paragraphs[0]
                    add_inline(p, txt)
                    for rr in p.runs:
                        rr.font.size = Pt(9.5)
            doc.add_paragraph().paragraph_format.space_after = Pt(4)
            continue

        # 标题层级
        m = re.match(r'^(#{1,4})\s+(.*)$', line)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            p = doc.add_paragraph()
            r = p.add_run(text)
            r.bold = True
            r.font.size = Pt({1: 16, 2: 13, 3: 11.5, 4: 10.5}[level])
            set_cjk(r, BODY_FONT)
            if level <= 2:
                r.font.color.rgb = RGBColor(0x1B, 0x4F, 0x72)
            p.paragraph_format.space_before = Pt({1: 12, 2: 10, 3: 8, 4: 6}[level])
            p.paragraph_format.space_after = Pt(4)
            i += 1
            continue

        # 分隔线
        if re.match(r'^\s*---+\s*$', line):
            p = doc.add_paragraph()
            pPr = p._element.get_or_add_pPr()
            bdr = OxmlElement('w:pBdr')
            bottom = OxmlElement('w:bottom')
            bottom.set(qn('w:val'), 'single')
            bottom.set(qn('w:sz'), '4')
            bottom.set(qn('w:color'), 'C8CDD4')
            bdr.append(bottom)
            pPr.append(bdr)
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(6)
            i += 1
            continue

        # 引用块（⚠️ 警示）
        if line.strip().startswith('>'):
            buf = []
            while i < len(lines) and lines[i].strip().startswith('>'):
                buf.append(re.sub(r'^\s*>\s?', '', lines[i]))
                i += 1
            for b in buf:
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.5)
                add_inline(p, b.strip())
                for rr in p.runs:
                    rr.font.size = Pt(9.5)
                    if '⚠️' in b or '机密' in b:
                        rr.font.color.rgb = ACCENT
                shade(p, 'FDF1EF')
            continue

        # 无序列表
        m = re.match(r'^(\s*)[-*]\s+(.*)$', line)
        if m:
            p = doc.add_paragraph(style='List Bullet')
            add_inline(p, m.group(2))
            for rr in p.runs:
                if rr.font.size is None:
                    rr.font.size = Pt(10.5)
            i += 1
            continue

        # 有序列表
        m = re.match(r'^(\s*)\d+\.\s+(.*)$', line)
        if m:
            p = doc.add_paragraph(style='List Number')
            add_inline(p, m.group(2))
            i += 1
            continue

        # 空行
        if not line.strip():
            i += 1
            continue

        # 段落
        p = doc.add_paragraph()
        add_inline(p, line.strip())
        p.paragraph_format.space_after = Pt(4)
        i += 1

    # 页脚：机密标记
    footer = sec.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fr = footer.add_run('机密 · 无尽割草签名密钥 · 请勿外传')
    fr.font.size = Pt(8)
    fr.font.color.rgb = DIM
    set_cjk(fr, BODY_FONT)

    doc.save(OUT)
    print('已生成', OUT, os.path.getsize(OUT), 'bytes')
    return OUT


if __name__ == '__main__':
    build()
