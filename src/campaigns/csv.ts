export function csvCell(value:unknown):string {
  const text=String(value??"");
  const safe=/^[\u0000-\u0020]*[=+@-]/.test(text)?"'"+text:text;
  return '"'+safe.replaceAll('"','""')+'"';
}
export function csvRows(rows:readonly (readonly unknown[])[]) {
  return rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
}
