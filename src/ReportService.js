function setPdfFolder_(actor, input) {
  const data = requireObject_(input, 'PDF設定');
  const folderId = requireText_(data.folder_id, 'DriveフォルダーID', 200, true);
  const folder = DriveApp.getFolderById(folderId);
  folder.getName();
  const previous = getSetting_('pdf_folder_id');
  setSetting_('pdf_folder_id', folderId);
  appendHistory_(
    actor,
    'PDF_FOLDER_UPDATED',
    'SETTING',
    'pdf_folder_id',
    { folder_id: previous },
    { folder_id: folderId }
  );
  return { configured: true };
}

function generatePdf_(input) {
  const data = requireObject_(input, '帳票条件');
  const reportType = requireText_(data.report_type, '帳票種別', 40, true);
  const folderId = getSetting_('pdf_folder_id');
  assertLvms_(
    folderId,
    'CONFIGURATION_ERROR',
    'PDF保存先が未設定です。管理者が設定画面からDriveフォルダーを指定してください。'
  );
  const folder = DriveApp.getFolderById(folderId);
  let title;
  let columns;
  let rows;

  if (reportType === 'VEHICLE_INVENTORY') {
    title = '車両一覧';
    columns = ['登録番号', '車名', '車両区分', '状態', '車検期限'];
    rows = readTable_('Vehicles').filter(function (vehicle) {
      return String(vehicle.status) !== 'DELETED';
    }).map(function (vehicle) {
      return [
        vehicle.plate_number, vehicle.vehicle_name, vehicle.vehicle_type,
        vehicle.status, vehicle.inspection_date
      ];
    });
  } else if (reportType === 'RESERVATION_HISTORY') {
    title = '予約・貸出履歴';
    columns = ['予定貸出', '予定返却', '登録番号', '顧客番号', '顧客名', '状態'];
    rows = listReservations_({
      startAt: data.startAt || '',
      endAt: data.endAt || '',
      status: data.status || '',
      query: data.query || ''
    }).map(function (reservation) {
      return [
        formatDateTime_(reservation.scheduled_start),
        formatDateTime_(reservation.scheduled_end),
        reservation.vehicle ? reservation.vehicle.plate_number : '',
        reservation.customer_number,
        reservation.customer_name,
        reservation.status
      ];
    });
  } else if (reportType === 'LENDING_FORM') {
    const reservationId = requireText_(data.reservation_id, '予約ID', 100, true);
    const reservation = findRecordById_('Reservations', 'reservation_id', reservationId);
    assertLvms_(
      reservation && !reservation.deleted_at && String(reservation.status) !== 'CANCELLED',
      'VALIDATION_ERROR',
      '帳票を作成できる予約が見つかりません。'
    );
    const vehicle = findRecordById_('Vehicles', 'vehicle_id', reservation.vehicle_id) || {};
    title = '代車貸出確認書';
    columns = ['項目', '内容'];
    rows = [
      ['顧客番号', reservation.customer_number],
      ['顧客名', reservation.customer_name],
      ['車両', [vehicle.vehicle_name, vehicle.plate_number].filter(Boolean).join(' / ')],
      ['予定貸出日時', formatDateTime_(reservation.scheduled_start)],
      ['予定返却日時', formatDateTime_(reservation.scheduled_end)],
      ['貸出時走行距離', reservation.mileage_start],
      ['備考', reservation.notes]
    ];
  } else {
    throw lvmsError_('VALIDATION_ERROR', '指定された帳票種別には対応していません。');
  }

  const html = buildReportHtml_(title, columns, rows);
  const timestamp = Utilities.formatDate(new Date(), LVMS_TIME_ZONE, 'yyyyMMdd-HHmmss');
  const file = folder.createFile(
    HtmlService.createHtmlOutput(html)
      .getBlob()
      .getAs(MimeType.PDF)
      .setName('LVMS-' + reportType + '-' + timestamp + '.pdf')
  );
  return {
    fileId: file.getId(),
    fileName: file.getName(),
    url: file.getUrl()
  };
}

function buildReportHtml_(title, columns, rows) {
  const head = columns.map(function (column) {
    return '<th>' + escapeHtml_(column) + '</th>';
  }).join('');
  const body = rows.length
    ? rows.map(function (row) {
      return '<tr>' + row.map(function (value) {
        return '<td>' + escapeHtml_(value) + '</td>';
      }).join('') + '</tr>';
    }).join('')
    : '<tr><td colspan="' + columns.length + '">該当するデータはありません。</td></tr>';
  return '<!doctype html><html><head><meta charset="utf-8"><style>' +
    'body{font-family:"Noto Sans JP","Noto Sans CJK JP",sans-serif;color:#17233b;padding:24px}' +
    'h1{font-size:20px;margin:0 0 16px}table{border-collapse:collapse;width:100%}' +
    'th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;font-size:11px}' +
    'th{background:#eef2f8}tr{page-break-inside:avoid}' +
    '</style></head><body><h1>' + escapeHtml_(title) + '</h1><table><thead><tr>' +
    head + '</tr></thead><tbody>' + body + '</tbody></table></body></html>';
}
