function listMaintenance_(filter) {
  const options = filter || {};
  const from = options.startAt ? parseIsoDateTime_(options.startAt, '開始日時').getTime() : null;
  const to = options.endAt ? parseIsoDateTime_(options.endAt, '終了日時').getTime() : null;
  const vehicleId = String(options.vehicle_id || '');
  const status = String(options.status || '');
  const vehicles = {};
  readTable_('Vehicles').forEach(function (vehicle) {
    vehicles[String(vehicle.vehicle_id)] = vehicle;
  });
  return readTable_('Maintenance').filter(function (item) {
    if (vehicleId && String(item.vehicle_id) !== vehicleId) {
      return false;
    }
    if (status && String(item.status) !== status) {
      return false;
    }
    const start = dateValue_(item.start_at);
    const end = dateValue_(item.end_at);
    if (from !== null && end && end.getTime() <= from) {
      return false;
    }
    if (to !== null && start && start.getTime() >= to) {
      return false;
    }
    const result = {};
    Object.keys(item).forEach(function (key) {
      if (key !== '__rowNumber') {
        result[key] = item[key];
      }
    });
    result.vehicle = vehicles[String(item.vehicle_id)] || null;
    return result;
  }).map(toClientRecord_);
}

function createMaintenance_(actor, input) {
  const data = validateMaintenanceInput_(input);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const vehicle = findRecordById_('Vehicles', 'vehicle_id', data.vehicle_id);
    assertLvms_(
      vehicle && String(vehicle.status) !== 'DELETED',
      'VEHICLE_NOT_FOUND',
      '車両が見つかりません。'
    );
    assertMaintenancePeriodAvailable_(data.vehicle_id, data.start_at, data.end_at, '');
    const now = new Date();
    const record = {
      maintenance_id: newId_(),
      vehicle_id: data.vehicle_id,
      maintenance_type: data.maintenance_type,
      title: data.title,
      start_at: data.start_at,
      end_at: data.end_at,
      actual_end: '',
      status: 'SCHEDULED',
      vendor: data.vendor,
      cost: data.cost,
      notes: data.notes,
      staff_id: actor.staffId,
      created_at: now
    };
    insertRecord_('Maintenance', record);
    appendHistory_(actor, 'MAINTENANCE_CREATED', 'MAINTENANCE', record.maintenance_id, null, record);
    return toClientRecord_(record);
  } finally {
    lock.releaseLock();
  }
}

function updateMaintenance_(actor, input) {
  const data = validateMaintenanceInput_(input);
  const maintenanceId = requireText_(input.maintenance_id, '整備ID', 100, true);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Maintenance', 'maintenance_id', maintenanceId);
    assertLvms_(
      current && String(current.status) === 'SCHEDULED',
      'VALIDATION_ERROR',
      '変更できる整備予定が見つかりません。'
    );
    const vehicle = findRecordById_('Vehicles', 'vehicle_id', data.vehicle_id);
    assertLvms_(
      vehicle && String(vehicle.status) !== 'DELETED',
      'VEHICLE_NOT_FOUND',
      '車両が見つかりません。'
    );
    assertMaintenancePeriodAvailable_(data.vehicle_id, data.start_at, data.end_at, maintenanceId);
    const updates = {
      vehicle_id: data.vehicle_id,
      maintenance_type: data.maintenance_type,
      title: data.title,
      start_at: data.start_at,
      end_at: data.end_at,
      vendor: data.vendor,
      cost: data.cost,
      notes: data.notes
    };
    const updated = updateRecord_('Maintenance', 'maintenance_id', maintenanceId, updates);
    appendHistory_(actor, 'MAINTENANCE_UPDATED', 'MAINTENANCE', maintenanceId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function startMaintenance_(actor, input) {
  const data = requireObject_(input, '整備情報');
  const maintenanceId = requireText_(data.maintenance_id, '整備ID', 100, true);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Maintenance', 'maintenance_id', maintenanceId);
    assertLvms_(
      current && String(current.status) === 'SCHEDULED',
      'VALIDATION_ERROR',
      '開始できる整備予定が見つかりません。'
    );
    const vehicle = findRecordById_('Vehicles', 'vehicle_id', current.vehicle_id);
    assertLvms_(vehicle && String(vehicle.status) !== 'DELETED', 'VEHICLE_NOT_FOUND', '車両が見つかりません。');
    const updated = updateRecord_('Maintenance', 'maintenance_id', maintenanceId, {
      status: 'IN_PROGRESS'
    });
    if (String(vehicle.status) === 'ACTIVE') {
      updateRecord_('Vehicles', 'vehicle_id', current.vehicle_id, {
        status: 'MAINTENANCE',
        updated_at: new Date()
      });
    }
    appendHistory_(actor, 'MAINTENANCE_STARTED', 'MAINTENANCE', maintenanceId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function completeMaintenance_(actor, input) {
  const data = requireObject_(input, '整備情報');
  const maintenanceId = requireText_(data.maintenance_id, '整備ID', 100, true);
  const actualEnd = data.actual_end
    ? parseIsoDateTime_(data.actual_end, '整備完了日時')
    : new Date();
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Maintenance', 'maintenance_id', maintenanceId);
    assertLvms_(
      current && String(current.status) === 'IN_PROGRESS',
      'VALIDATION_ERROR',
      '完了できる整備が見つかりません。'
    );
    const start = dateValue_(current.start_at);
    assertLvms_(
      start && actualEnd > start,
      'VALIDATION_ERROR',
      '整備完了日時は整備開始日時より後にしてください。'
    );
    const vehicle = findRecordById_('Vehicles', 'vehicle_id', current.vehicle_id);
    assertLvms_(vehicle, 'VEHICLE_NOT_FOUND', '車両が見つかりません。');
    const updated = updateRecord_('Maintenance', 'maintenance_id', maintenanceId, {
      status: 'COMPLETED',
      actual_end: actualEnd
    });
    const otherInProgress = readTable_('Maintenance').some(function (item) {
      return String(item.maintenance_id) !== maintenanceId &&
        String(item.vehicle_id) === String(current.vehicle_id) &&
        String(item.status) === 'IN_PROGRESS';
    });
    if (!otherInProgress && String(vehicle.status) === 'MAINTENANCE') {
      updateRecord_('Vehicles', 'vehicle_id', current.vehicle_id, {
        status: 'ACTIVE',
        updated_at: new Date()
      });
    }
    appendHistory_(actor, 'MAINTENANCE_COMPLETED', 'MAINTENANCE', maintenanceId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function cancelMaintenance_(actor, input) {
  const data = requireObject_(input, '整備情報');
  const maintenanceId = requireText_(data.maintenance_id, '整備ID', 100, true);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Maintenance', 'maintenance_id', maintenanceId);
    assertLvms_(
      current && String(current.status) === 'SCHEDULED',
      'VALIDATION_ERROR',
      '取消できる整備予定が見つかりません。'
    );
    const updated = updateRecord_('Maintenance', 'maintenance_id', maintenanceId, {
      status: 'CANCELLED'
    });
    appendHistory_(actor, 'MAINTENANCE_CANCELLED', 'MAINTENANCE', maintenanceId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function validateMaintenanceInput_(input) {
  const data = requireObject_(input, '整備情報');
  const vehicleId = requireText_(data.vehicle_id, '車両', 100, true);
  const start = parseIsoDateTime_(data.start_at, '整備開始日時');
  const end = parseIsoDateTime_(data.end_at, '整備終了日時');
  assertLvms_(start < end, 'VALIDATION_ERROR', '整備終了日時は開始日時より後にしてください。');
  const cost = data.cost === '' || data.cost === null || data.cost === undefined
    ? ''
    : Number(data.cost);
  assertLvms_(
    cost === '' || (Number.isFinite(cost) && cost >= 0),
    'VALIDATION_ERROR',
    '費用は0以上の数値で入力してください。'
  );
  return {
    vehicle_id: vehicleId,
    maintenance_type: requireText_(data.maintenance_type, '整備種別', 80, true),
    title: requireText_(data.title, '整備内容', 160, true),
    start_at: start,
    end_at: end,
    vendor: requireText_(data.vendor, '業者', 120, false),
    cost: cost,
    notes: requireText_(data.notes, '備考', 1000, false)
  };
}

function assertMaintenancePeriodAvailable_(vehicleId, start, end, excludeId) {
  const startTime = start.getTime();
  const endTime = end.getTime();
  assertLvms_(
    findReservationConflicts_(vehicleId, startTime, endTime, '').length === 0,
    'MAINTENANCE_CONFLICT',
    '指定期間に予約または貸出があります。競合を解決してから登録してください。'
  );
  assertLvms_(
    findMaintenanceConflicts_(vehicleId, startTime, endTime, excludeId).length === 0,
    'MAINTENANCE_CONFLICT',
    '指定期間に別の整備予定があります。'
  );
}
