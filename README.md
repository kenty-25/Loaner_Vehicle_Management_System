# Loaner Vehicle Management System (LVMS)

代車の車両、予約、貸出・返却、整備を管理するWebアプリケーションの設計リポジトリです。

## 方針

- Google Apps Script（GAS）をバックエンド、Google Spreadsheetをデータストアとして使用します。
- 顧客マスタは作成せず、顧客番号と顧客名は予約ごとに入力・保存します。
- 車両の空き状況は日時を指定して検索し、予約保存時にサーバー側で再検証します。
- 予約一覧と日・週・月カレンダーを提供し、車両の利用停止・整備期間も管理します。
- スマートフォン、タブレット、PCに対応し、帳票をPDFで出力します。

## ドキュメント

- [システム概要](docs/system-overview.md)
- [データベース設計](docs/database-design.md)
- [画面設計](docs/screen-design.md)
- [API設計](docs/api-design.md)
- [業務ルール](docs/business-logic.md)
- [デプロイ設計](docs/deployment.md)
- [テスト計画](docs/test-cases.md)
- [運用手順](docs/operation-manual.md)

## 現在の状態

GASのWebアプリ、車両・予約・貸出返却・整備・帳票・スタッフ管理機能を`src/`に実装しています。Spreadsheet v1からの安全なv2移行、予約期間判定、認証失敗時の拒否を含むNode.js単体テストがあります。

### 開発・同期

- テスト: `node --test tests/lvms.test.js`
- 構文確認: `node --check src/Api.js`（他の`src/*.js`にも実施）
- GASソース同期: `clasp push`（Webアプリのデプロイは行いません）

### 初回設定と運用開始前の確認

1. Apps Scriptのプロジェクト設定でスクリプトプロパティ`LVMS_SETUP_ADMIN_EMAIL`に承認済み管理者のメールを設定します。メールは現在のGoogleアカウントと一致しないとセットアップ関数は拒否されます。
2. Apps Scriptエディタで`initializeLvmsSpreadsheet`を実行し、既存Spreadsheetをv2へ移行します。移行はReservationsの末尾に`return_condition`を追加し、既存行を維持します。
3. 初期管理者が未登録であることを確認し、承認されたアカウントでエディタから一度だけ`bootstrapLvmsFirstAdmin`を実行します。成功後、セットアップ用スクリプトプロパティは削除されます。
4. 管理者としてスタッフを登録し、帳票を使う場合はDrive保存フォルダーを設定します。
5. 許可対象アカウント・Webアプリの実行主体・`Session.getActiveUser().getEmail()`の実測を確認します。メールを取得できない場合、APIはアクセスを拒否します。

GASコードの同期とローカルテストはできますが、本番Webアプリのデプロイ、認証環境での実測、実DriveへのPDF生成、実端末でのUI確認は未実施です。認証方式と権限の検証が完了するまで本番運用に使用しないでください。詳細は[デプロイ設計](docs/deployment.md)と[テストケース](docs/test-cases.md)を参照してください。