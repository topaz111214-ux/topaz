import { firebaseConfig, supportEmail, wooAutoAccessEnabled } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, signOut, reload, sendSignInLinkToEmail,
  isSignInWithEmailLink, signInWithEmailLink
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {
  getFirestore, doc, getDoc, onSnapshot, runTransaction, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

const el = (id) => document.getElementById(id);
const gate = el('accessGate');
const description = el('accessDescription');
const message = el('accessMessage');
const form = el('accessForm');
const pending = el('pendingActions');
const firstRun = el('firstRunActions');
const status = el('cloudStatus');
let auth, db, currentUser, settingsRef, licenseUnsubscribe, settingsUnsubscribe;
let revision = 0;
let hasLoadedSettings = false;
let pendingSettings = null;
let pendingIdentityPayload = '';
let autoClaim = null;
let autoClaimReady = Promise.resolve();
let emailLinkCallbackUrl = '';
let latestPaymentMethod = '';
let latestOrderFound = null;

const authText = {
  ja: {
    appTitle: '時間管理システム', loginPrompt: '購入者アカウントでログインしてください。',
    emailPlaceholder: 'メールアドレス', passwordPlaceholder: 'パスワード（6文字以上）',
    passwordSignIn: 'パスワードでログイン', passwordSignUp: 'パスワードでアカウント作成', passwordReset: 'パスワード再設定',
    refresh: '確認し直す', resendVerification: '確認メールを再送', signOut: 'ログアウト',
    importLegacy: 'この端末の旧設定を取り込む', importFile: '設定ファイルを取り込む', startDefault: '初期設定から始める',
    copyIdentity: '情報をコピー', emailSeller: 'メールを作成',
    hint: '購入時と同じメールアドレスを入力してください。',
    flow: '① メールアドレスを入力\n②「ログインリンクをメールで受け取る」を押す\n③ 届いたメールのリンクを押す\n④ アプリに戻ると利用を開始できます',
    link: 'ログインリンクをメールで受け取る',
    confirm: 'このメールアドレスで続ける',
    signedOutHint: '別の端末でリンクを開いた場合は、購入時のメールアドレスを入力して続けてください。',
    sent: 'ログインリンクを送信しました。メールを開いてリンクを押すと、自動でアプリに戻り利用登録されます。',
    emailRequired: '購入時のメールアドレスを入力してください。',
    completeTitle: 'ログインリンクを開きました',
    completeHint: 'リンクを受け取ったメールアドレスを入力して続けてください。',
    emailVerified: (email) => `メールアドレス「${email}」を確認しました。`,
    orderNotFound: (email) => `このメールアドレス「${email}」に紐づく購入情報が見つかりません。購入時に入力したメールアドレスと異なる可能性があります。ログアウトし、購入時と同じメールアドレスでログインしてください。`,
    cardPending: 'カード決済の注文情報を受け取りました。決済情報の反映後、自動で利用可能になります。反映まで少し時間がかかる場合があります。',
    bankPending: 'メールアドレスを確認しました。銀行振込の入金確認後に利用できるようになります。',
    paymentPending: 'メールアドレスを確認しました。購入情報を確認しています。決済が反映されるまで少しお待ちください。',
    readyStatus: (email) => `メールアドレス確認済み・クラウド同期済み · ${email}`,
    paymentGuide: '<ol><li>購入時と同じメールアドレスでログインしてください</li><li>カード決済の場合は、決済情報の反映後に自動で利用可能になります</li><li>銀行振込の場合は、販売者の入金確認後に利用可能になります</li></ol><div class="access-small">この画面を閉じても大丈夫です。少し時間をおいてから「確認し直す」を押してください。注文確認メールが届いているのに利用できない場合は販売者へお問い合わせください。</div>'
  },
  en: {
    appTitle: 'Time Management System', loginPrompt: 'Sign in with your purchaser account.',
    emailPlaceholder: 'Email address', passwordPlaceholder: 'Password (at least 6 characters)',
    passwordSignIn: 'Sign in with password', passwordSignUp: 'Create account with password', passwordReset: 'Reset password',
    refresh: 'Check again', resendVerification: 'Resend verification email', signOut: 'Log out',
    importLegacy: 'Import previous settings from this device', importFile: 'Import settings file', startDefault: 'Start with default settings',
    copyIdentity: 'Copy account details', emailSeller: 'Compose email',
    hint: 'Enter the email address used for your purchase.',
    flow: '1. Enter your email address\n2. Select “Email me a sign-in link”\n3. Open the link in your email\n4. Return to the app to start using TIME-MS',
    link: 'Email me a sign-in link',
    confirm: 'Continue with this email',
    signedOutHint: 'If you opened the link on another device, enter the email address that received it.',
    sent: 'Sign-in link sent. Open it from your email to return to the app and activate your account.',
    emailRequired: 'Enter the email address used for your purchase.',
    completeTitle: 'Sign-in link opened',
    completeHint: 'Enter the email address that received the link to continue.',
    emailVerified: (email) => `Email address confirmed: ${email}.`,
    orderNotFound: (email) => `No purchase was found for ${email}. This may differ from the email entered at checkout. Sign out, then sign in with the same email address used for your purchase.`,
    cardPending: 'We received your card order details. Access activates automatically after the payment update arrives; this may take a few minutes.',
    bankPending: 'Your email address is confirmed. Access will be enabled after your bank transfer is verified.',
    paymentPending: 'Your email address is confirmed. We are checking your purchase; please wait for the payment update.',
    readyStatus: (email) => `Email confirmed · Cloud synced · ${email}`,
    paymentGuide: '<ol><li>Sign in with the email address used for your purchase.</li><li>Card payments activate automatically after the payment update arrives.</li><li>Bank transfers activate after the seller confirms receipt.</li></ol><div class="access-small">You may close this page. Wait a little, then select “Check again.” Contact the seller if your order email has arrived but access is still unavailable.</div>'
  },
  th: {
    appTitle: 'ระบบจัดการเวลา', loginPrompt: 'เข้าสู่ระบบด้วยบัญชีผู้ซื้อ',
    emailPlaceholder: 'ที่อยู่อีเมล', passwordPlaceholder: 'รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)',
    passwordSignIn: 'เข้าสู่ระบบด้วยรหัสผ่าน', passwordSignUp: 'สร้างบัญชีด้วยรหัสผ่าน', passwordReset: 'ตั้งรหัสผ่านใหม่',
    refresh: 'ตรวจสอบอีกครั้ง', resendVerification: 'ส่งอีเมลยืนยันอีกครั้ง', signOut: 'ออกจากระบบ',
    importLegacy: 'นำเข้าการตั้งค่าเดิมจากอุปกรณ์นี้', importFile: 'นำเข้าไฟล์การตั้งค่า', startDefault: 'เริ่มด้วยการตั้งค่าเริ่มต้น',
    copyIdentity: 'คัดลอกข้อมูลบัญชี', emailSeller: 'เขียนอีเมล',
    hint: 'กรอกอีเมลเดียวกับที่ใช้ซื้อ',
    flow: '1. กรอกอีเมล\n2. กด “ส่งลิงก์เข้าสู่ระบบทางอีเมล”\n3. เปิดลิงก์ที่ได้รับทางอีเมล\n4. กลับมายังแอปเพื่อเริ่มใช้งาน TIME-MS',
    link: 'ส่งลิงก์เข้าสู่ระบบทางอีเมล',
    confirm: 'ดำเนินการต่อด้วยอีเมลนี้',
    signedOutHint: 'หากเปิดลิงก์บนอุปกรณ์อื่น ให้กรอกอีเมลที่ได้รับลิงก์',
    sent: 'ส่งลิงก์เข้าสู่ระบบแล้ว เปิดลิงก์ในอีเมลเพื่อกลับมายังแอปและเปิดใช้งานบัญชี',
    emailRequired: 'กรอกอีเมลที่ใช้ซื้อ',
    completeTitle: 'เปิดลิงก์เข้าสู่ระบบแล้ว',
    completeHint: 'กรอกอีเมลที่ได้รับลิงก์เพื่อดำเนินการต่อ',
    emailVerified: (email) => `ยืนยันอีเมลแล้ว: ${email}`,
    orderNotFound: (email) => `ไม่พบข้อมูลการซื้อสำหรับ ${email} อีเมลนี้อาจไม่ตรงกับอีเมลที่ใช้สั่งซื้อ กรุณาออกจากระบบ แล้วเข้าสู่ระบบด้วยอีเมลเดียวกับที่ใช้ซื้อ`,
    cardPending: 'ได้รับข้อมูลคำสั่งซื้อที่ชำระด้วยบัตรแล้ว ระบบจะเปิดใช้งานอัตโนมัติเมื่อข้อมูลการชำระเงินอัปเดต อาจใช้เวลาสักครู่',
    bankPending: 'ยืนยันอีเมลแล้ว จะเปิดใช้งานหลังจากผู้ขายตรวจสอบการโอนเงิน',
    paymentPending: 'ยืนยันอีเมลแล้ว กำลังตรวจสอบข้อมูลการซื้อ กรุณารอการอัปเดตการชำระเงิน',
    readyStatus: (email) => `ยืนยันอีเมลแล้ว · ซิงค์คลาวด์แล้ว · ${email}`,
    paymentGuide: '<ol><li>เข้าสู่ระบบด้วยอีเมลเดียวกับที่ใช้ซื้อ</li><li>การชำระด้วยบัตรจะเปิดใช้งานอัตโนมัติเมื่อระบบได้รับข้อมูลการชำระเงิน</li><li>การโอนเงินจะเปิดใช้งานหลังผู้ขายยืนยันยอดเงิน</li></ol><div class="access-small">ปิดหน้านี้ได้ รอสักครู่แล้วกด “ตรวจสอบอีกครั้ง” หากได้รับอีเมลคำสั่งซื้อแล้วแต่ยังใช้งานไม่ได้ โปรดติดต่อผู้ขาย</div>'
  }
};

function updateAccessLanguage(lang = window.currentLang || 'ja') {
  const copy = authText[lang] || authText.ja;
  const hint = el('authEmailLinkHint');
  const flow = el('authFlowNote');
  const linkButton = el('emailLinkButton');
  const confirmButton = el('emailLinkConfirmButton');
  const title = el('accessTitle');
  const emailInput = el('accountEmail');
  const passwordInput = el('accountPassword');
  if (title) title.textContent = copy.appTitle;
  if (emailInput) { emailInput.placeholder = copy.emailPlaceholder; emailInput.setAttribute('aria-label', copy.emailPlaceholder); }
  if (passwordInput) { passwordInput.placeholder = copy.passwordPlaceholder; passwordInput.setAttribute('aria-label', copy.passwordPlaceholder); }
  const labels = {
    signInButton: copy.passwordSignIn, signUpButton: copy.passwordSignUp, resetPasswordButton: copy.passwordReset,
    refreshAccessButton: copy.refresh, sendVerificationButton: copy.resendVerification,
    pendingSignOutButton: copy.signOut, firstRunSignOutButton: copy.signOut,
    importLegacyButton: copy.importLegacy, importFileButton: copy.importFile,
    startDefaultButton: copy.startDefault, copyIdentityButton: copy.copyIdentity, emailSellerButton: copy.emailSeller
  };
  for (const [id, text] of Object.entries(labels)) if (el(id)) el(id).textContent = text;
  if (hint) hint.textContent = emailLinkCallbackUrl ? copy.completeHint : copy.hint;
  if (flow) flow.textContent = emailLinkCallbackUrl ? '' : (copy.flow || '');
  if (linkButton) linkButton.textContent = copy.link;
  if (confirmButton) confirmButton.textContent = copy.confirm;
  if (auth) auth.languageCode = lang;
}
window.updateAccessLanguage = updateAccessLanguage;

function setEmailLinkCallbackMode(enabled) {
  for (const [id, hidden] of Object.entries({
    emailLinkButton: enabled, emailLinkConfirmButton: !enabled,
    accountPassword: enabled, signInButton: enabled, signUpButton: enabled,
    resetPasswordButton: enabled
  })) {
    const node = el(id);
    if (node) node.hidden = hidden;
  }
}

function showGate(text, mode) {
  gate.hidden = false;
  const copy = authText[window.currentLang] || authText.ja;
  description.textContent = mode === 'auth' && (text === '購入者アカウントでログインしてください。' || text === 'ログインしてください。') ? copy.loginPrompt : text;
  message.textContent = '';
  form.hidden = mode !== 'auth';
  pending.hidden = mode !== 'pending';
  firstRun.hidden = mode !== 'first';
  el('cloudTools').hidden = true;
  el('pendingGuide').textContent = '';
  el('pendingIdentity').hidden = true;
  el('sendVerificationButton').hidden = true;
  setEmailLinkCallbackMode(Boolean(emailLinkCallbackUrl) && mode === 'auth');
  updateAccessLanguage();
}

function setPendingGuide(kind, user) {
  const guide = el('pendingGuide');
  if (kind === 'verification') {
    guide.innerHTML = `<strong>メールアドレスの確認が必要です（${user.email}）</strong><ol><li>受信箱と迷惑メールフォルダーで確認メールを探します</li><li>メール内の確認リンクを開きます</li><li>この画面に戻り「確認し直す」を押します</li></ol><div class="access-small">メールアドレスを間違えた場合は、下の「ログアウト」を押し、購入時に入力した正しいメールアドレスでログインリンクを受け取ってください。誤ったアドレスのアカウントはそのまま残りますが、購入情報が一致しないため利用権限は付きません。</div>`;
    el('sendVerificationButton').hidden = Boolean(user.emailVerified);
    return;
  }
  if (kind === 'emailMismatch') {
    const lang = window.currentLang || 'ja';
    const guidance = {
      ja: '<strong>購入時のメールアドレスをご確認ください</strong><ol><li>この画面に表示されたメールアドレスと、WooCommerceで購入時に入力したメールアドレスが同じか確認します</li><li>異なる場合は「ログアウト」を押します</li><li>ログイン画面で購入時のメールアドレスを入力し、届いたログインリンクを開きます</li></ol><div class="access-small">注文情報が見つかるまでは「確認し直す」を押しても利用開始できません。</div>',
      en: '<strong>Check the email address used at checkout</strong><ol><li>Compare the email shown here with the email entered in WooCommerce at purchase.</li><li>If they differ, select “Log out.”</li><li>On the login screen, enter the checkout email and open the sign-in link sent to it.</li></ol><div class="access-small">Access cannot be enabled by checking again until the matching order is found.</div>',
      th: '<strong>ตรวจสอบอีเมลที่ใช้สั่งซื้อ</strong><ol><li>เปรียบเทียบอีเมลที่แสดงที่นี่กับอีเมลที่กรอกใน WooCommerce ตอนสั่งซื้อ</li><li>หากไม่ตรงกัน ให้กด “ออกจากระบบ”</li><li>กรอกอีเมลที่ใช้สั่งซื้อในหน้าเข้าสู่ระบบ แล้วเปิดลิงก์ที่ส่งไปยังอีเมลนั้น</li></ol><div class="access-small">การกดตรวจสอบอีกครั้งจะไม่เปิดใช้งานจนกว่าจะพบคำสั่งซื้อที่ตรงกัน</div>'
    };
    guide.innerHTML = guidance[lang] || guidance.ja;
    el('sendVerificationButton').hidden = true;
    return;
  }
  if (kind === 'license') {
    guide.innerHTML = '<strong>販売者の利用登録を待っています</strong><ol><li>下の「情報をコピー」または「メールを作成」を押します</li><li>販売者へメールアドレスと利用者IDを送ります</li><li>販売者の登録完了後、この画面で「確認し直す」を押します</li></ol><div class="access-small">登録が完了するまで、この画面を閉じても問題ありません。後日、同じメールアドレスでログインできます。</div>';
    const box = el('pendingIdentity');
    const text = el('pendingIdentityText');
    text.replaceChildren();
    const emailLine = document.createElement('div');
    emailLine.textContent = `メールアドレス：${user.email}`;
    const uidLine = document.createElement('div');
    uidLine.className = 'access-id-value';
    uidLine.textContent = `利用者ID：${user.uid}`;
    text.append(emailLine, uidLine);
    pendingIdentityPayload = `時間管理システムの利用登録をお願いします。\n\nメールアドレス：${user.email}\n利用者ID：${user.uid}\n\n購入者名・注文番号（任意）：`;
    box.hidden = false;
  }
  if (kind === 'automatic') {
    const copy = authText[window.currentLang] || authText.ja;
    const method = latestPaymentMethod.toLowerCase();
    const isBankTransfer = ['bacs', 'bank_transfer', 'direct_bank_transfer'].includes(method);
    const isCard = ['woocommerce_payments', 'stripe', 'square_credit_card', 'credit_card', 'card'].includes(method) || /card|visa|mastercard|カード|クレジット/i.test(method);
    const notice = isBankTransfer ? copy.bankPending : isCard ? copy.cardPending : copy.paymentPending;
    guide.innerHTML = `<strong>${notice}</strong>${copy.paymentGuide}`;
    el('sendVerificationButton').hidden = true;
  }
}

function showError(error) {
  console.error(error);
  const map = {
    'auth/invalid-credential': 'メールアドレスまたはパスワードを確認してください。',
    'auth/email-already-in-use': 'このメールアドレスは登録済みです。「ログイン」を押してください。パスワードを忘れた場合は「パスワード再設定」を押してください。',
    'auth/weak-password': 'パスワードは6文字以上にしてください。',
    'auth/invalid-email': 'メールアドレスを確認してください。',
    'auth/operation-not-allowed': 'メールリンク認証がまだ有効になっていません。販売者へお問い合わせください。',
    'auth/expired-action-code': 'ログインリンクの有効期限が切れました。アプリで新しいリンクを受け取ってください。',
    'auth/invalid-action-code': 'このログインリンクは無効か、すでに使用されています。アプリで新しいリンクを受け取ってください。',
    'auth/too-many-requests': '試行回数が多いため、しばらく待ってください。',
    'permission-denied': 'データへのアクセスが許可されていません。管理者に連絡してください。'
  };
  message.textContent = map[error.code] || `処理に失敗しました: ${error.message || error}`;
}

function validateSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !['basicSettings', 'courses', 'displayLabels', 'displayColors', 'settingsSchemaVersion'].some(key => Object.prototype.hasOwnProperty.call(value, key))) {
    throw new Error('設定ファイルの形式が正しくありません。');
  }
  if (!window.normalizeSettingsPayload) throw new Error('設定の更新処理を読み込めませんでした。再読み込みしてください。');
  return window.normalizeSettingsPayload(value);
}

function finishReady(data, nextRevision) {
  revision = nextRevision;
  hasLoadedSettings = true;
  window.applyCloudSettings(validateSettings(data));
  gate.hidden = true;
  el('cloudTools').hidden = false;
  const copy = authText[window.currentLang] || authText.ja;
  status.textContent = copy.readyStatus(currentUser.email);
}

function clearListeners() {
  if (licenseUnsubscribe) licenseUnsubscribe();
  if (settingsUnsubscribe) settingsUnsubscribe();
  licenseUnsubscribe = settingsUnsubscribe = null;
  window.cloudStore = null;
  currentUser = settingsRef = pendingSettings = null;
  revision = 0;
  hasLoadedSettings = false;
  latestPaymentMethod = '';
  latestOrderFound = null;
}

async function saveSettings(payload) {
  if (!currentUser || !settingsRef) throw new Error('ログインが必要です。');
  if (!navigator.onLine) throw new Error('オフラインです。通信が戻ってから保存してください。');
  const cleaned = validateSettings(payload);
  const expectedRevision = revision;
  status.textContent = 'クラウドに保存中…';
  try {
    const nextRevision = await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(settingsRef);
      const storedRevision = snapshot.exists() ? snapshot.data().revision : 0;
      const actualRevision = Number.isInteger(storedRevision) && storedRevision >= 0 ? storedRevision : 0;
      if (actualRevision !== expectedRevision) {
        throw new Error('別の端末で設定が更新されました。設定画面を閉じ、最新の設定を確認してから再編集してください。');
      }
      const next = actualRevision + 1;
      transaction.set(settingsRef, { ...cleaned, revision: next, updatedAt: serverTimestamp() });
      return next;
    });
    revision = nextRevision;
    finishReady(cleaned, nextRevision);
  } catch (error) {
    status.textContent = 'クラウド保存に失敗しました';
    throw error;
  }
}

function listenForSettings() {
  settingsUnsubscribe = onSnapshot(settingsRef, (snapshot) => {
    if (!snapshot.exists()) {
      if (!window.cloudStore) return;
      const legacy = localStorage.getItem('TIME_MANAGER_SETTINGS_V1');
      el('importLegacyButton').hidden = !legacy;
      showGate('初回の設定を選んでください。以前の設定ファイルも取り込めます。', 'first');
      return;
    }
    const data = snapshot.data();
    const storedRevision = Number.isInteger(data.revision) && data.revision >= 0 ? data.revision : 0;
    if (hasLoadedSettings && storedRevision <= revision) return;
    const settingsWithRevision = { ...data, revision: storedRevision };
    if (el('settingModal').classList.contains('open')) {
      pendingSettings = settingsWithRevision;
      status.textContent = '別の端末で設定が更新されました。設定画面を閉じて確認してください。';
    } else {
      finishReady(settingsWithRevision, storedRevision);
    }
  }, (error) => showError(error));
}

async function activate(user) {
  clearListeners();
  currentUser = user;
  if (!user.emailVerified) {
    showGate(`確認メールを ${user.email} に送信しました。メール内のリンクを押して、メールアドレスを確認してください。`, 'pending');
    setPendingGuide('verification', user);
    return;
  }
  showGate('購入者情報を確認しています…');
  let claimError = false;
  if (wooAutoAccessEnabled) {
    try {
      await autoClaimReady;
      if (!autoClaim) throw new Error('購入情報確認機能を読み込めませんでした。');
      await user.getIdToken(true);
      const claim = await autoClaim();
      latestPaymentMethod = claim?.data?.paymentMethod || '';
      latestOrderFound = claim?.data?.orderFound === true;
    } catch (error) {
      console.error(error);
      claimError = true;
    }
  }
  const licenseRef = doc(db, 'licenses', user.uid);
  const license = await getDoc(licenseRef);
  if (auth.currentUser?.uid !== user.uid) return;
  if (!license.exists() || license.data().active !== true) {
    if (wooAutoAccessEnabled) {
      const copy = authText[window.currentLang] || authText.ja;
      if (!claimError && latestOrderFound === false) {
        showGate(copy.orderNotFound(user.email), 'pending');
        setPendingGuide('emailMismatch', user);
        return;
      }
      const method = latestPaymentMethod.toLowerCase();
      const isBankTransfer = ['bacs', 'bank_transfer', 'direct_bank_transfer'].includes(method);
      const isCard = ['woocommerce_payments', 'stripe', 'square_credit_card', 'credit_card', 'card'].includes(method) || /card|visa|mastercard|カード|クレジット/i.test(method);
      const verified = copy.emailVerified(user.email);
      const paymentMessage = isBankTransfer ? copy.bankPending : isCard ? copy.cardPending : copy.paymentPending;
      showGate(claimError ? '購入情報の照合で通信エラーが発生しました。時間をおいて「確認し直す」を押してください。' :
        `${verified} ${paymentMessage}`, 'pending');
      setPendingGuide('automatic', user);
    } else {
      showGate('アカウント登録は完了しています。購入後、販売者に利用登録を依頼してください。', 'pending');
      setPendingGuide('license', user);
    }
    return;
  }
  settingsRef = doc(db, 'users', user.uid, 'settings', 'current');
  window.cloudStore = { save: saveSettings, uid: user.uid };
  licenseUnsubscribe = onSnapshot(licenseRef, (snapshot) => {
    if (!snapshot.exists() || snapshot.data().active !== true) {
      if (settingsUnsubscribe) settingsUnsubscribe();
      settingsUnsubscribe = null;
      window.cloudStore = null;
      showGate('利用登録を確認できません。', 'pending');
      setPendingGuide(wooAutoAccessEnabled ? 'automatic' : 'license', user);
    }
  }, showError);
  listenForSettings();
}

async function refreshAccess() {
  const button = el('refreshAccessButton');
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = '確認中…';
  message.textContent = '利用登録を確認しています…';
  try {
    if (!auth.currentUser) return showGate('ログインしてください。', 'auth');
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    await activate(auth.currentUser);
  } catch (error) { showError(error); }
  finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function finishEmailLinkSignIn(email) {
  const address = String(email || '').trim();
  if (!address) throw new Error((authText[window.currentLang] || authText.ja).emailRequired);
  if (!emailLinkCallbackUrl || !isSignInWithEmailLink(auth, emailLinkCallbackUrl)) {
    throw new Error('ログインリンクが見つかりません。メール内のリンクをもう一度開いてください。');
  }
  await signInWithEmailLink(auth, address, emailLinkCallbackUrl);
  localStorage.removeItem('TIME_MS_EMAIL_LINK_ADDRESS');
  emailLinkCallbackUrl = '';
  history.replaceState(history.state, document.title, window.location.pathname + window.location.hash);
  updateAccessLanguage();
}

async function handleEmailLinkCallback() {
  if (!isSignInWithEmailLink(auth, window.location.href)) return;
  emailLinkCallbackUrl = window.location.href;
  showGate((authText[window.currentLang] || authText.ja).completeTitle, 'auth');
  updateAccessLanguage();
  const savedEmail = emailFromSignInLink(window.location.href) || localStorage.getItem('TIME_MS_EMAIL_LINK_ADDRESS');
  if (!savedEmail) return;
  el('accountEmail').value = savedEmail;
  try {
    await finishEmailLinkSignIn(savedEmail);
  } catch (error) {
    showError(error);
  }
}

function emailFromSignInLink(href) {
  let candidate = href;
  for (let depth = 0; depth < 3; depth += 1) {
    let parsed;
    try { parsed = new URL(candidate); } catch { return ''; }
    const email = parsed.searchParams.get('purchaseEmail');
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email;
    candidate = parsed.searchParams.get('continueUrl') || parsed.searchParams.get('link') || '';
    if (!candidate) return '';
  }
  return '';
}

function bindActions() {
  el('emailLinkButton').onclick = async () => {
    try {
      const email = el('accountEmail').value.trim();
      if (!email) throw new Error((authText[window.currentLang] || authText.ja).emailRequired);
      const actionCodeSettings = {
        url: `${window.location.origin}${window.location.pathname}`,
        handleCodeInApp: true
      };
      await sendSignInLinkToEmail(auth, email, actionCodeSettings);
      localStorage.setItem('TIME_MS_EMAIL_LINK_ADDRESS', email);
      message.textContent = (authText[window.currentLang] || authText.ja).sent;
    } catch (error) { showError(error); }
  };
  el('emailLinkConfirmButton').onclick = async () => {
    try { await finishEmailLinkSignIn(el('accountEmail').value); }
    catch (error) { showError(error); }
  };
  el('signInButton').onclick = async () => {
    try { await signInWithEmailAndPassword(auth, el('accountEmail').value.trim(), el('accountPassword').value); }
    catch (error) { showError(error); }
  };
  el('signUpButton').onclick = async () => {
    try {
      const result = await createUserWithEmailAndPassword(auth, el('accountEmail').value.trim(), el('accountPassword').value);
      await sendEmailVerification(result.user);
      showGate(`確認メールを ${result.user.email} に送信しました。`, 'pending');
      setPendingGuide('verification', result.user);
    } catch (error) { showError(error); }
  };
  el('resetPasswordButton').onclick = async () => {
    try {
      const email = el('accountEmail').value.trim();
      if (!email) throw new Error('メールアドレスを入力してください。');
      await sendPasswordResetEmail(auth, email);
      message.textContent = '再設定メールを送信しました。受信箱を確認してください。';
    } catch (error) { showError(error); }
  };
  el('refreshAccessButton').onclick = refreshAccess;
  el('sendVerificationButton').onclick = async () => {
    try {
      if (!auth.currentUser) throw new Error('ログイン状態を確認できません。ログインし直してください。');
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        el('sendVerificationButton').hidden = true;
        message.textContent = 'このメールアドレスは確認済みです。確認メールの再送は不要です。購入時のメールアドレスが異なる場合は、ログアウトして正しいメールアドレスでログインしてください。';
        return;
      }
      await sendEmailVerification(auth.currentUser);
      message.textContent = `確認メールを ${auth.currentUser.email} に再送しました。受信箱と迷惑メールフォルダーをご確認ください。`;
    } catch (error) { showError(error); }
  };
  el('copyIdentityButton').onclick = async () => {
    try {
      await navigator.clipboard.writeText(pendingIdentityPayload);
      message.textContent = '販売者へ送る情報をコピーしました。メール本文に貼り付けて送信してください。';
    } catch (error) { showError(error); }
  };
  el('emailSellerButton').onclick = () => {
    const subject = encodeURIComponent('時間管理システムの利用登録依頼');
    const body = encodeURIComponent(`${pendingIdentityPayload}\n`);
    window.location.href = `mailto:${supportEmail}?subject=${subject}&body=${body}`;
  };
  const doSignOut = () => signOut(auth).catch(showError);
  el('pendingSignOutButton').onclick = doSignOut;
  el('firstRunSignOutButton').onclick = doSignOut;
  el('appSignOutButton').onclick = doSignOut;
  el('startDefaultButton').onclick = async () => {
    try { await saveSettings(window.getDefaultSettings()); }
    catch (error) { showError(error); }
  };
  el('importLegacyButton').onclick = async () => {
    try {
      const raw = localStorage.getItem('TIME_MANAGER_SETTINGS_V1');
      if (!raw) throw new Error('旧設定が見つかりません。');
      await saveSettings(validateSettings(JSON.parse(raw)));
      localStorage.removeItem('TIME_MANAGER_SETTINGS_V1');
    } catch (error) { showError(error); }
  };
  el('importFileButton').onclick = () => el('settingsFile').click();
  el('btnRestoreSettings').onclick = () => el('settingsFile').click();
  el('settingsFile').onchange = async (event) => {
    try {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 1024 * 1024) throw new Error('設定ファイルは1MB以下にしてください。');
      const restored = validateSettings(JSON.parse(await file.text()));
      const lang = window.currentLang || 'ja';
      const confirmText = {
        ja: '選択したバックアップで、現在のクラウド設定を置き換えます。復元後はほかの端末にも反映されます。続けますか？',
        en: 'This backup will replace the current cloud settings and sync to your other devices. Continue?',
        th: 'ไฟล์สำรองนี้จะแทนที่การตั้งค่าบนคลาวด์ปัจจุบันและซิงก์ไปยังอุปกรณ์อื่น ดำเนินการต่อหรือไม่?'
      }[lang] || '選択したバックアップで現在のクラウド設定を置き換えます。続けますか？';
      if (!window.confirm(confirmText)) return;
      await saveSettings(restored);
      if (document.getElementById('settingModal')?.classList.contains('open')) {
        window.populateModalFromState?.();
        window.renderDisplayLabelInputs?.();
      }
    } catch (error) { showError(error); }
    finally { event.target.value = ''; }
  };
  const exportSettings = () => {
    const data = validateSettings(window.appState);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const language = window.currentLang || 'ja';
    link.download = language === 'en' ? 'TIME-MS-settings-backup.json' : language === 'th' ? 'TIME-MS-สำรองการตั้งค่า.json' : '時間管理システム_設定バックアップ.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  el('exportSettingsButton').onclick = exportSettings;
  window.addEventListener('settingsClosed', () => {
    if (pendingSettings) {
      const data = pendingSettings;
      pendingSettings = null;
      finishReady(data, data.revision);
    }
  });
}

if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'YOUR_API_KEY' ||
    !firebaseConfig.projectId || firebaseConfig.projectId === 'YOUR_PROJECT_ID') {
  showGate('Firebaseプロジェクトの設定が未入力です。付属の「導入手順.md」に沿って設定してください。');
} else {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    auth.languageCode = window.currentLang || 'ja';
    db = getFirestore(app);
    if (wooAutoAccessEnabled) {
      autoClaimReady = import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js')
        .then(({ getFunctions, httpsCallable }) => {
          autoClaim = httpsCallable(getFunctions(app, 'asia-northeast1'), 'claimTimeManagerPurchase');
        })
        .catch(error => { console.error(error); });
    }
    bindActions();
    updateAccessLanguage();
    handleEmailLinkCallback();
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        clearListeners();
        window.applyCloudSettings(window.getDefaultSettings());
        showGate('購入者アカウントでログインしてください。', 'auth');
      } else activate(user).catch(showError);
    });
  } catch (error) { showError(error); }
}
