/** Александр и Екатерина · 27.02.2027 · анкета на сайте → Google Таблица. */
const RSVP = {
  SHEET_NAME: 'Ответы гостей',
  WEDDING: 'aleksandr-ekaterina-2027-02-27',
  HEADERS: ['Дата ответа', 'Фамилия и имя', 'Присутствие в ЗАГСе', 'Напитки', 'Другой напиток', 'ID ответа'],
  DRINKS: ['Шампанское', 'Белое вино', 'Красное вино', 'Водка', 'Коньяк', 'Виски', 'Безалкогольные напитки']
};

/** Один раз запустите из редактора. Повторный запуск не очищает ответы. */
function setupRsvp() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SPREADSHEET_ID');
  const book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('Александр и Екатерина — ответы гостей — 27.02.2027');
  props.setProperty('SPREADSHEET_ID', book.getId());
  book.setSpreadsheetTimeZone('Europe/Samara');
  let sheet = book.getSheetByName(RSVP.SHEET_NAME);
  if (!sheet) {
    sheet = !id && book.getSheets().length === 1 ? book.getSheets()[0].setName(RSVP.SHEET_NAME) : book.insertSheet(RSVP.SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) sheet.appendRow(RSVP.HEADERS);
  checkHeaders_(sheet);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, RSVP.HEADERS.length).setBackground('#333333').setFontColor('#ffffff').setFontWeight('bold').setWrap(true);
  sheet.setRowHeight(1, 42);
  sheet.setColumnWidth(1, 170);
  sheet.setColumnWidth(2, 230);
  sheet.setColumnWidth(3, 190);
  sheet.setColumnWidth(4, 350);
  sheet.setColumnWidth(5, 230);
  sheet.setColumnWidth(6, 290);
  if (!sheet.getFilter()) sheet.getRange(1, 1, sheet.getMaxRows(), RSVP.HEADERS.length).createFilter();
  console.log('Таблица ответов: ' + book.getUrl());
}

function sheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Сначала запустите setupRsvp.');
  const sheet = SpreadsheetApp.openById(id).getSheetByName(RSVP.SHEET_NAME);
  if (!sheet) throw new Error('Лист ответов не найден.');
  checkHeaders_(sheet);
  return sheet;
}

function checkHeaders_(sheet) {
  const actual = sheet.getRange(1, 1, 1, RSVP.HEADERS.length).getValues()[0];
  if (!RSVP.HEADERS.every((value, index) => actual[index] === value)) throw new Error('Столбцы таблицы не совпадают с настройками.');
}

function validId_(id) {
  return typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
}

function safeCell_(value) {
  const text = String(value || '').trim();
  return /^[=+@\-\t\r]/.test(text) ? "'" + text : text;
}

function saved_(sheet, id) {
  const rows = sheet.getLastRow();
  return rows >= 2 && Boolean(sheet.getRange(2, 6, rows - 1, 1).createTextFinder(id).matchEntireCell(true).findNext());
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let requestId = '';
  try {
    const body = e && e.postData && e.postData.contents;
    if (!body || body.length > 5000) throw new Error('Некорректный запрос.');
    const data = JSON.parse(body);
    requestId = data.requestId;
    if (!validId_(requestId)) throw new Error('Некорректный ID.');
    if (data.wedding !== RSVP.WEDDING || data.website) throw new Error('Некорректное приглашение.');
    if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.length > 150) throw new Error('Укажите фамилию и имя.');
    if (!['Да', 'Нет'].includes(data.attendance)) throw new Error('Укажите, будете ли вы в ЗАГСе.');
    if (!Array.isArray(data.drinks) || data.drinks.length > RSVP.DRINKS.length || data.drinks.some(item => !RSVP.DRINKS.includes(item))) throw new Error('Проверьте список напитков.');
    if (typeof data.other !== 'string' || data.other.length > 150) throw new Error('Слишком длинное название напитка.');
    if (!data.drinks.length && !data.other.trim()) throw new Error('Укажите предпочтения по напиткам.');
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sheet = sheet_();
      if (!saved_(sheet, requestId)) {
        sheet.appendRow([new Date(), safeCell_(data.name), data.attendance, [...new Set(data.drinks)].join(', '), safeCell_(data.other), requestId]);
        sheet.getRange(sheet.getLastRow(), 1).setNumberFormat('dd.MM.yyyy HH:mm:ss');
        SpreadsheetApp.flush();
      }
      return json_({ ok: true, requestId });
    } finally { lock.releaseLock(); }
  } catch (error) {
    console.error(String(error));
    return json_({ ok: false, requestId, error: 'Не удалось сохранить ответ. Проверьте поля и попробуйте ещё раз.' });
  }
}

/** Только статус записи по случайному ID. Данные гостей через GET не выдаются. */
function doGet(e) {
  const params = e && e.parameter || {};
  const requestId = params.requestId || '';
  let result = { ok: false, requestId };
  if (params.action === 'status' && validId_(requestId)) {
    try { result.ok = saved_(sheet_(), requestId); }
    catch (error) { result.error = 'Приём ответов временно недоступен. Пожалуйста, попробуйте позже.'; }
  }
  if (typeof params.callback === 'string' && /^rsvp_[a-f0-9]{32}$/.test(params.callback)) {
    return ContentService.createTextOutput(params.callback + '(' + JSON.stringify(result) + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return json_(result);
}
