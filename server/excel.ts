import ExcelJS from 'exceljs';
import { listUsers } from './admin.ts';
import { fmtDate } from './texts.ts';

export async function sheet(cols: [string, string, number][], rows: object[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Ro'yxat", { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map(([header, key, width]) => ({ header, key, width }));
  ws.addRows(rows);
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const studentsXlsx = async (filter: Parameters<typeof listUsers>[0] = {}) => sheet(
  [['Ism familiya', 'name', 30], ['Fakultet', 'faculty', 28], ["Yo'nalish", 'direction', 28], ['Guruh', 'grp', 12], ['Kurs', 'course', 8], ['Telefon', 'phone', 18], ['Telegram', 'username', 20], ["Ro'yxatdan o'tgan", 'date', 20]],
  (await listUsers({ ...filter, limit: 1e6 })).rows.map((u) => ({ ...u, date: fmtDate(u.registered_at!) })));
