// Temporary public access for isolated test data; disable before using any real data.
var LVMS_PUBLIC_TEST_MODE = true;

function resolveCurrentUser_() {
  const email = normalizeEmail_(Session.getActiveUser().getEmail());
  assertLvms_(
    email,
    'AUTHENTICATION_REQUIRED',
    'Googleアカウントを確認できません。組織の認証設定を確認してください。'
  );
  const matches = readTable_('Users').filter(function (row) {
    return normalizeEmail_(row.email) === email &&
      String(row.status) === 'ACTIVE';
  });
  assertLvms_(
    matches.length === 1,
    matches.length > 1 ? 'SYSTEM_ERROR' : 'AUTHENTICATION_REQUIRED',
    matches.length > 1
      ? 'ユーザー設定に重複があります。管理者へ連絡してください。'
      : '利用可能なスタッフとして登録されていません。'
  );
  const user = matches[0];
  assertLvms_(
    Object.prototype.hasOwnProperty.call(LVMS_ROLE_LEVEL, String(user.role)),
    'SYSTEM_ERROR',
    'ユーザーのロール設定が不正です。'
  );
  return {
    staffId: String(user.staff_id),
    email: email,
    name: String(user.staff_name || ''),
    role: String(user.role)
  };
}
