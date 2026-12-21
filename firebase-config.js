// Firebase コンソールの既存ウェブアプリ「TIME-MS」の接続設定。
// この設定値は接続先の識別子です。秘密鍵やサービスアカウント鍵はここに書かないでください。
export const firebaseConfig = {
  apiKey: "AIzaSyDbhU9k0Rg-gjm88BleHpRmRTVuA_aPkkw",
  authDomain: "time-ms-83141.firebaseapp.com",
  projectId: "time-ms-83141",
  storageBucket: "time-ms-83141.firebasestorage.app",
  messagingSenderId: "994212206940",
  appId: "1:994212206940:web:af79d329a60c628475c999",
  measurementId: "G-JYL9LTJW39"
};

// 利用登録依頼の送信先（購入者画面の「メールを作成」で使用）
export const supportEmail = "info@isan-topaz.com";

// WooCommerce連携のCloud Functionsをデプロイし、対象商品を設定した後でtrueにします。
export const wooAutoAccessEnabled = true;
