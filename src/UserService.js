function listUsers_() {
  return readTable_('Users').map(function (row) {
    return {
      staff_id: row.staff_id,
      email: row.email,
      staff_name: row.staff_name,
      role: row.role,
      status: row.status,
      created_at: row.created_at
    };
  }).map(toClientRecord_);
}

function manageUser_(actor, input) {
  const data = requireObject_(input, 'スタッフ情報');
  const operation = requireText_(data.operation, '操作', 20, true);
  const email = normalizeEmail_(requireText_(data.email, 'メールアドレス', 254, true));
  assertLvms_(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'VALIDATION_ERROR',
    'メールアドレスを確認してください。'
  );
  const staffName = requireText_(data.staff_name, 'スタッフ名', 120, true);
  const role = requireText_(data.role, 'ロール', 20, true);
  const status = requireText_(data.status, '状態', 20, true);
  assertLvms_(
    ['ADMIN', 'MANAGER', 'STAFF'].indexOf(role) !== -1 &&
      ['ACTIVE', 'DISABLED'].indexOf(status) !== -1,
    'VALIDATION_ERROR',
    'ロールまたは状態を確認してください。'
  );
  assertLvms_(
    ['CREATE', 'UPDATE'].indexOf(operation) !== -1,
    'VALIDATION_ERROR',
    'スタッフ操作を確認してください。'
  );
  const staffId = operation === 'UPDATE'
    ? requireText_(data.staff_id, 'スタッフID', 100, true)
    : newId_();
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const users = readTable_('Users');
    const current = operation === 'UPDATE'
      ? users.filter(function (user) {
        return String(user.staff_id) === staffId;
      })[0]
      : null;
    assertLvms_(
      operation !== 'UPDATE' || current,
      'VALIDATION_ERROR',
      '対象スタッフが見つかりません。'
    );
    assertLvms_(
      !users.some(function (user) {
        return normalizeEmail_(user.email) === email &&
          String(user.staff_id) !== staffId;
      }),
      'VALIDATION_ERROR',
      'このメールアドレスはすでに登録されています。'
    );
    if (current && String(current.role) === 'ADMIN' &&
        (role !== 'ADMIN' || status !== 'ACTIVE')) {
      const activeAdmins = users.filter(function (user) {
        return String(user.role) === 'ADMIN' && String(user.status) === 'ACTIVE';
      });
      assertLvms_(
        activeAdmins.length > 1,
        'VALIDATION_ERROR',
        '最後の有効な管理者は無効化または降格できません。'
      );
    }

    const now = new Date();
    const record = {
      staff_id: staffId,
      email: email,
      staff_name: staffName,
      role: role,
      status: status,
      created_at: current ? current.created_at : now
    };
    if (current) {
      updateRecord_('Users', 'staff_id', staffId, record);
    } else {
      insertRecord_('Users', record);
    }
    appendHistory_(
      actor,
      operation === 'CREATE' ? 'USER_CREATED' : 'USER_UPDATED',
      'USER',
      staffId,
      current || null,
      record
    );
    return {
      staff_id: staffId,
      email: email,
      staff_name: staffName,
      role: role,
      status: status,
      created_at: toClientValue_(record.created_at)
    };
  } finally {
    lock.releaseLock();
  }
}
