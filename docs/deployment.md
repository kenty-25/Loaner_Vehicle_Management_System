# デプロイ設計

## 現状

指定されたApps Scriptプロジェクトに`src/`のGAS・HtmlServiceソースをclaspで同期する構成である。スクリプトプロパティ`LVMS_SPREADSHEET_ID`は設定済み。Webアプリは既存デプロイID `AKfycbzedUgojvWwCnWCkBoFOviFVbnLa4AWzV3UcvA0D5K4xrCYga2Bx5sgr9iMFWGd6AYR`で公開し、URLを維持して更新する。

プロジェクトのタイムゾーンは`Asia/Tokyo`、V8ランタイムと未捕捉例外のCloudログ記録は有効である。現在は一時的に`LVMS_PUBLIC_TEST_MODE`を有効にし、`src/appsscript.json`で匿名アクセスを許可している。このモードでは予約・貸出・返却・車両・整備・スタッフ管理・PDF生成を含む全APIが認証なしで実行され、Apps Script実行者の権限でSpreadsheetやDriveを変更できる。公開URLを知る全員がデータを書き換えられるため、テストデータ専用とし、実データを入れない。テスト終了時は`src/Auth.js`のフラグを`false`に戻し、`webapp.access`を`ANYONE`に戻して同じ既存デプロイIDを更新する。

`src/appsscript.json`の`webapp`設定と、Apps Scriptの「デプロイを管理」で対象IDがWebアプリであることを維持・確認する。この設定がない状態でclaspから既存IDを更新すると、デプロイがライブラリ扱いになりWebアプリURLが利用できなくなる。

## 前提決定ゲート

通常運用では`Session.getActiveUser().getEmail()`を取得し、`Users`シート上のACTIVEアカウントと照合する。メールが取得できない・スタッフ登録がない・複数一致する場合はfail-closedで拒否する。クライアント指定のスタッフID・ロールは認証根拠にしない。例外は明示的に有効化した`LVMS_PUBLIC_TEST_MODE`のみで、この状態では全APIの認証・ロール確認を迂回するため、本番利用では必ず無効にする。

本番デプロイ前に、以下を文書化し、テストアカウントで確認する。

- 許可するGoogleアカウント（単一Workspace、複数Workspace、個人アカウント等）
- Webアプリの実行主体
- 実際のデプロイ実行主体・アクセス範囲における`Session.getActiveUser().getEmail()`の実測結果（空にならないこと）
- Spreadsheet・Driveに付与する権限
- 初期管理者の登録と無効化手順
- 開発環境と本番環境の分離方法、デプロイ承認者

セットアップ関数の実行前に、プロジェクト設定でScript Property`LVMS_SETUP_ADMIN_EMAIL`へ承認済み管理者のメールを明示設定する。初期管理者はSpreadsheet初期化後、同じGoogleアカウントでApps Scriptエディタから`bootstrapLvmsFirstAdmin`を一度だけ実行する。メール不一致やUsersシートに既存スタッフがある場合は拒否し、成功後にScript Propertyを削除する。Web画面から初期管理者を作るAPIは用意しない。将来スキーマ移行を実行するときは、再度このプロパティを設定する。

本人のメールアドレスを取得できず、信頼できる認証・認可が実証できない環境では本番デプロイを行わない。特に「デプロイしたユーザーとして実行」時に実利用者のメールを取れない構成では、認証要件を満たさない。クライアントから送られるロールやスタッフIDで代替しない。

## clasp・GAS設定案

- claspの同期元を`src/`に限定する。
- `src/appsscript.json`にV8ランタイム、`Asia/Tokyo`タイムゾーン、必要最小限のOAuthスコープを定義する。
- `.clasp.json`は同期先Script IDを持つ。環境別設定を混同しないよう、開発・本番の管理方法を決める。
- Script ID自体は秘密の認証情報ではないが、本番先を誤操作しないため、公開・配布範囲と作業手順を管理する。
- Spreadsheet IDやDriveフォルダーIDは環境別に設定する。秘密情報をソースに直書きしない。資格情報・パスワードを保存しない。
- 開発用SpreadsheetとDriveフォルダーで検証し、本番データを開発テストに使用しない。

## 同期・デプロイの標準手順

1. 変更対象ブランチ、接続中のGASプロジェクト、環境名を確認する。
2. 認証・権限設定とデータ接続先が対象環境に一致することを確認し、`src/appsscript.json`の`webapp`設定を保持する。
3. ローカルの静的検査・ユニットテストを実行する。
4. claspで開発プロジェクトに同期する。
5. テスト用Spreadsheetで初期化、検索、予約競合、PDF、権限を確認する。
6. 「デプロイを管理」で既存のWebアプリIDを確認し、`clasp deploy --deploymentId <既存ID> --description "<変更内容>"`で更新する。ライブラリのIDは指定しない。
7. デプロイ管理画面でWebアプリのURLと実行主体・アクセス範囲を確認し、既存URLで動作確認後、バージョン、日時、担当者、戻し方を記録する。
8. 本番への反映は明示的な承認後に行う。自動デプロイは設けない。

本番データのスキーマ移行は、事前バックアップ、移行内容のレビュー、テスト環境でのリハーサル、移行後検証、復旧手順を必須とする。

## 運用上の注意

- `PropertiesService`、Spreadsheet、Driveのどこに何を保存するかを一覧化し、アクセス権を最小化する。
- PDF保存先フォルダーは専用にし、閲覧権限・ファイル名・保持期間を定義する。
- PDF保存先フォルダーIDは管理者がWeb画面で設定する。履歴帳票は顧客情報を含むためMANAGER以上に制限する。
- GASサービスのクォータ・実行時間・LockService待ち時間を監視し、失敗を記録・通知する。
- デプロイ成功を操作ログやclaspの同期結果だけで判断せず、実際のWebアプリを確認する。
