function listVehicles_(filter) {
  const options = filter || {};
  const query = String(options.query || '').trim().toLowerCase();
  const includeDeleted = options.includeDeleted === true;
  return readTable_('Vehicles').filter(function (vehicle) {
    if (!includeDeleted && (String(vehicle.status) === 'DELETED' || vehicle.deleted_at)) {
      return false;
    }
    if (!query) {
      return true;
    }
    return [
      vehicle.plate_number, vehicle.vehicle_name, vehicle.vehicle_type,
      vehicle.maker, vehicle.model
    ].some(function (value) {
      return String(value || '').toLowerCase().indexOf(query) !== -1;
    });
  }).map(toClientRecord_);
}

function createVehicle_(actor, input) {
  const data = requireObject_(input, '車両情報');
  const plateNumber = requireText_(data.plate_number, '登録番号', 80, true);
  const normalizedPlate = normalizePlateNumber_(plateNumber);
  const vehicleName = requireText_(data.vehicle_name, '車名', 120, true);
  const vehicleType = requireText_(data.vehicle_type, '車両区分', 80, false);
  const maker = requireText_(data.maker, 'メーカー', 80, false);
  const model = requireText_(data.model, '型式', 80, false);
  const color = requireText_(data.color, '色', 40, false);
  const inspectionDate = parseDateOnly_(data.inspection_date, '車検期限', false);
  const notes = requireText_(data.notes, '備考', 1000, false);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const duplicate = readTable_('Vehicles').some(function (vehicle) {
      return normalizePlateNumber_(vehicle.plate_number) === normalizedPlate;
    });
    assertLvms_(!duplicate, 'VALIDATION_ERROR', '同じ登録番号の車両がすでに登録されています。');
    const now = new Date();
    const record = {
      vehicle_id: newId_(),
      plate_number: plateNumber,
      vehicle_name: vehicleName,
      vehicle_type: vehicleType,
      maker: maker,
      model: model,
      color: color,
      status: 'ACTIVE',
      inspection_date: inspectionDate,
      notes: notes,
      created_at: now,
      updated_at: now,
      deleted_at: ''
    };
    insertRecord_('Vehicles', record);
    appendHistory_(actor, 'VEHICLE_CREATED', 'VEHICLE', record.vehicle_id, null, record);
    return toClientRecord_(record);
  } finally {
    lock.releaseLock();
  }
}

function updateVehicle_(actor, input) {
  const data = requireObject_(input, '車両情報');
  const vehicleId = requireText_(data.vehicle_id, '車両ID', 100, true);
  const updates = {
    plate_number: requireText_(data.plate_number, '登録番号', 80, true),
    vehicle_name: requireText_(data.vehicle_name, '車名', 120, true),
    vehicle_type: requireText_(data.vehicle_type, '車両区分', 80, false),
    maker: requireText_(data.maker, 'メーカー', 80, false),
    model: requireText_(data.model, '型式', 80, false),
    color: requireText_(data.color, '色', 40, false),
    inspection_date: parseDateOnly_(data.inspection_date, '車検期限', false),
    notes: requireText_(data.notes, '備考', 1000, false),
    updated_at: new Date()
  };
  const normalizedPlate = normalizePlateNumber_(updates.plate_number);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Vehicles', 'vehicle_id', vehicleId);
    assertLvms_(
      current && String(current.status) !== 'DELETED' && !current.deleted_at,
      'VEHICLE_NOT_FOUND',
      '車両が見つかりません。'
    );
    const duplicate = readTable_('Vehicles').some(function (vehicle) {
      return String(vehicle.vehicle_id) !== vehicleId &&
        normalizePlateNumber_(vehicle.plate_number) === normalizedPlate;
    });
    assertLvms_(!duplicate, 'VALIDATION_ERROR', '同じ登録番号の車両がすでに登録されています。');
    const updated = updateRecord_('Vehicles', 'vehicle_id', vehicleId, updates);
    appendHistory_(actor, 'VEHICLE_UPDATED', 'VEHICLE', vehicleId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function setVehicleStatus_(actor, input) {
  const data = requireObject_(input, '車両状態');
  const vehicleId = requireText_(data.vehicle_id, '車両ID', 100, true);
  const status = requireText_(data.status, '車両状態', 30, true);
  const reason = requireText_(data.reason, '変更理由', 500, false);
  assertLvms_(
    ['ACTIVE', 'STOPPED', 'MAINTENANCE', 'DELETED'].indexOf(status) !== -1,
    'VALIDATION_ERROR',
    '指定された車両状態は使用できません。'
  );
  assertLvms_(
    status !== 'STOPPED' || reason.length > 0,
    'VALIDATION_ERROR',
    '利用停止の理由を入力してください。'
  );
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Vehicles', 'vehicle_id', vehicleId);
    assertLvms_(
      current && String(current.status) !== 'DELETED' && !current.deleted_at,
      'VEHICLE_NOT_FOUND',
      '車両が見つかりません。'
    );
    if (status === 'DELETED') {
      const activeReservation = readTable_('Reservations').some(function (reservation) {
        return String(reservation.vehicle_id) === vehicleId &&
          ['RESERVED', 'RENTED'].indexOf(String(reservation.status)) !== -1;
      });
      assertLvms_(
        !activeReservation,
        'VALIDATION_ERROR',
        '予約または貸出中の車両は削除できません。'
      );
      const activeMaintenance = readTable_('Maintenance').some(function (item) {
        return String(item.vehicle_id) === vehicleId &&
          ['SCHEDULED', 'IN_PROGRESS'].indexOf(String(item.status)) !== -1;
      });
      assertLvms_(
        !activeMaintenance,
        'VALIDATION_ERROR',
        '整備予定または整備実施中の車両は削除できません。'
      );
    }
    if (status === 'ACTIVE') {
      const rented = readTable_('Reservations').some(function (reservation) {
        return String(reservation.vehicle_id) === vehicleId &&
          String(reservation.status) === 'RENTED';
      });
      const inProgressMaintenance = readTable_('Maintenance').some(function (item) {
        return String(item.vehicle_id) === vehicleId &&
          String(item.status) === 'IN_PROGRESS';
      });
      assertLvms_(
        !rented && !inProgressMaintenance,
        'VEHICLE_UNAVAILABLE',
        '貸出中または整備実施中の車両は利用可能にできません。'
      );
    }
    const updates = {
      status: status,
      updated_at: new Date(),
      deleted_at: status === 'DELETED' ? new Date() : ''
    };
    if (reason) {
      updates.notes = [String(current.notes || ''), reason].filter(Boolean).join('\n');
    }
    const updated = updateRecord_('Vehicles', 'vehicle_id', vehicleId, updates);
    appendHistory_(actor, 'VEHICLE_STATUS_CHANGED', 'VEHICLE', vehicleId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}
