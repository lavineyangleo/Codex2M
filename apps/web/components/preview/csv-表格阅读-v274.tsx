'use client';

import { useMemo, useState } from 'react';
import Papa from 'papaparse';
import { decodeText } from '@/lib/preview/text-文档解码-v274';

const pageSize = 50;
const maxRows = 10000;
const maxColumns = 100;

export default function CsvReader({ bytes }: { bytes: ArrayBuffer }) {
  const [page, setPage] = useState(0);
  const { rows, columns, clipped } = useMemo(() => {
    const parsed = Papa.parse(decodeText(bytes), {
      delimitersToGuess: [',', '\t', ';', '|'], skipEmptyLines: true, preview: maxRows + 1,
    });
    const data = parsed.data as string[][];
    const width = data.reduce((n, row) => Math.max(n, row.length), 0);
    return { rows: data.slice(0, maxRows), columns: Math.min(width, maxColumns),
      clipped: data.length > maxRows || width > maxColumns };
  }, [bytes]);
  if (!rows.length) return <p role="status">表格没有可显示的内容。</p>;
  const pages = Math.ceil(rows.length / pageSize);
  const start = page * pageSize;
  return <div className="file-reader-v274">
    <div className="reader-tools-v274">
      <span>{clipped ? '预览前 ' : ''}{rows.length} 行 · {columns} 列</span>
      {pages > 1 && <>
        <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        <span>{page + 1} / {pages}</span>
        <button type="button" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>下一页</button>
      </>}
    </div>
    <div className="csv-scroll-v274" key={page} tabIndex={0}>
      <table aria-label="CSV 文件内容">
        <tbody>{rows.slice(start, start + pageSize).map((row, index) =>
          <tr key={index} className={start + index === 0 ? 'csv-first-v274' : undefined}>
            <th scope="row">{start + index + 1}</th>
            {Array.from({ length: columns }, (_, j) => <td key={j}>{row[j] ?? ''}</td>)}
          </tr>)}</tbody>
      </table>
    </div>
  </div>;
}
