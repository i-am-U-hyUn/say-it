/* SAY·IT — languages & built-in phrasebook (offline fallback + one-tap chips) */
(function () {
  'use strict';

  var LANGS = {
    ko: { code: 'KO', name: '한국어', en: 'Korean', label: '한국어', tag: 'ko-KR', mm: 'ko', match: ['ko'] },
    en: { code: 'EN', name: 'English', en: 'English', label: 'ENGLISH', tag: 'en-US', mm: 'en', match: ['en-us', 'en-gb', 'en'] },
    ja: { code: 'JA', name: '日本語', en: 'Japanese', label: '日本語', tag: 'ja-JP', mm: 'ja', match: ['ja-jp', 'ja'] },
    zh: { code: 'ZH', name: '简体中文', en: 'Simplified Chinese', label: '中文 · 简体', tag: 'zh-CN', mm: 'zh-CN', match: ['zh-cn', 'zh-hans', 'zh'] },
    es: { code: 'ES', name: 'Español', en: 'Spanish', label: 'ESPAÑOL', tag: 'es-ES', mm: 'es', match: ['es-es', 'es'] },
    fr: { code: 'FR', name: 'Français', en: 'French', label: 'FRANÇAIS', tag: 'fr-FR', mm: 'fr', match: ['fr-fr', 'fr'] },
    de: { code: 'DE', name: 'Deutsch', en: 'German', label: 'DEUTSCH', tag: 'de-DE', mm: 'de', match: ['de-de', 'de'] }
  };

  var LANG_ORDER = ['ko', 'en', 'ja', 'zh', 'es', 'fr', 'de'];

  var CATEGORIES = [
    { id: 'daily', name: '일상' },
    { id: 'travel', name: '여행' },
    { id: 'work', name: '업무' },
    { id: 'emergency', name: '긴급' }
  ];

  /* Every phrase exists in all 7 languages: it powers the one-tap chips and works as the
     offline dictionary when the free translation API cannot be reached. */
  var PHRASES = [
    /* ── 일상 ─────────────────────────────── */
    { id: 'hello', cat: 'daily',
      ko: '안녕하세요.', en: 'Hello.', ja: 'こんにちは。', zh: '你好。', es: 'Hola.', fr: 'Bonjour.', de: 'Hallo.' },
    { id: 'thanks', cat: 'daily',
      ko: '감사합니다.', en: 'Thank you.', ja: 'ありがとうございます。', zh: '谢谢。', es: 'Gracias.', fr: 'Merci.', de: 'Danke.' },
    { id: 'sorry', cat: 'daily',
      ko: '죄송합니다.', en: "I'm sorry.", ja: 'すみません。', zh: '对不起。', es: 'Lo siento.', fr: 'Désolé.', de: 'Entschuldigung.' },
    { id: 'okay', cat: 'daily',
      ko: '괜찮아요.', en: "It's okay.", ja: '大丈夫です。', zh: '没关系。', es: 'Está bien.', fr: "C'est bon.", de: 'Kein Problem.' },
    { id: 'nice', cat: 'daily',
      ko: '만나서 반갑습니다.', en: 'Nice to meet you.', ja: 'はじめまして。', zh: '很高兴认识你。', es: 'Mucho gusto.', fr: 'Enchanté.', de: 'Freut mich.' },
    { id: 'slow', cat: 'daily',
      ko: '천천히 말해 주세요.', en: 'Please speak slowly.', ja: 'ゆっくり話してください。', zh: '请说慢一点。', es: 'Hable despacio, por favor.', fr: "Parlez lentement, s'il vous plaît.", de: 'Bitte sprechen Sie langsamer.' },
    { id: 'again', cat: 'daily',
      ko: '다시 한 번 말해 주세요.', en: 'Could you say that again?', ja: 'もう一度言ってください。', zh: '请再说一遍。', es: '¿Puede repetirlo?', fr: 'Pouvez-vous répéter ?', de: 'Können Sie das bitte wiederholen?' },
    { id: 'wait', cat: 'daily',
      ko: '잠시만 기다려 주세요.', en: 'Please wait a moment.', ja: '少々お待ちください。', zh: '请稍等一下。', es: 'Espere un momento, por favor.', fr: 'Veuillez patienter un instant.', de: 'Bitte warten Sie einen Moment.' },

    /* ── 여행 ─────────────────────────────── */
    { id: 'toilet', cat: 'travel',
      ko: '화장실이 어디예요?', en: 'Where is the restroom?', ja: 'お手洗いはどこですか？', zh: '洗手间在哪里？', es: '¿Dónde está el baño?', fr: 'Où sont les toilettes ?', de: 'Wo ist die Toilette?' },
    { id: 'price', cat: 'travel',
      ko: '이거 얼마예요?', en: 'How much is this?', ja: 'これはいくらですか？', zh: '这个多少钱？', es: '¿Cuánto cuesta esto?', fr: 'Combien ça coûte ?', de: 'Wie viel kostet das?' },
    { id: 'take', cat: 'travel',
      ko: '이걸로 할게요.', en: "I'll take this one.", ja: 'これにします。', zh: '我要这个。', es: 'Me llevo esto.', fr: 'Je prends ça.', de: 'Ich nehme das.' },
    { id: 'card', cat: 'travel',
      ko: '카드로 계산할게요.', en: "I'll pay by card.", ja: 'カードで払います。', zh: '我刷卡。', es: 'Pagaré con tarjeta.', fr: 'Je paie par carte.', de: 'Ich zahle mit Karte.' },
    { id: 'airport', cat: 'travel',
      ko: '공항으로 가 주세요.', en: 'Please take me to the airport.', ja: '空港までお願いします。', zh: '请送我去机场。', es: 'Lléveme al aeropuerto, por favor.', fr: "Emmenez-moi à l'aéroport, s'il vous plaît.", de: 'Bitte bringen Sie mich zum Flughafen.' },
    { id: 'stop', cat: 'travel',
      ko: '여기서 멈춰 주세요.', en: 'Please stop here.', ja: 'ここで止めてください。', zh: '请在这里停车。', es: 'Pare aquí, por favor.', fr: "Arrêtez-vous ici, s'il vous plaît.", de: 'Bitte halten Sie hier.' },
    { id: 'reserve', cat: 'travel',
      ko: '예약했습니다.', en: 'I have a reservation.', ja: '予約しています。', zh: '我有预约。', es: 'Tengo una reserva.', fr: "J'ai une réservation.", de: 'Ich habe eine Reservierung.' },
    { id: 'wifi', cat: 'travel',
      ko: '와이파이 비밀번호가 뭐예요?', en: "What's the Wi-Fi password?", ja: 'Wi-Fiのパスワードは何ですか？', zh: 'Wi-Fi密码是多少？', es: '¿Cuál es la contraseña del wifi?', fr: 'Quel est le mot de passe du Wi-Fi ?', de: 'Wie lautet das WLAN-Passwort?' },

    /* ── 업무 ─────────────────────────────── */
    { id: 'meeting-start', cat: 'work',
      ko: '회의를 시작하겠습니다.', en: "Let's begin the meeting.", ja: '会議を始めます。', zh: '现在开始会议。', es: 'Empecemos la reunión.', fr: 'Commençons la réunion.', de: 'Beginnen wir mit der Besprechung.' },
    { id: 'share', cat: 'work',
      ko: '자료를 공유드리겠습니다.', en: "I'll share the materials with you.", ja: '資料を共有いたします。', zh: '我来分享一下资料。', es: 'Voy a compartir los materiales.', fr: 'Je vais partager les documents.', de: 'Ich teile die Unterlagen mit Ihnen.' },
    { id: 'schedule', cat: 'work',
      ko: '일정을 확인해 주세요.', en: 'Please check the schedule.', ja: 'スケジュールをご確認ください。', zh: '请确认一下日程。', es: 'Por favor, revise el calendario.', fr: 'Veuillez vérifier le planning.', de: 'Bitte prüfen Sie den Zeitplan.' },
    { id: 'review', cat: 'work',
      ko: '이 부분을 다시 검토해 주세요.', en: 'Please review this part again.', ja: 'この部分をもう一度ご確認ください。', zh: '请再确认一下这部分。', es: 'Por favor, revise esta parte de nuevo.', fr: 'Veuillez revoir cette partie.', de: 'Bitte prüfen Sie diesen Teil noch einmal.' },
    { id: 'deadline', cat: 'work',
      ko: '언제까지 필요하세요?', en: 'When do you need it by?', ja: 'いつまでに必要ですか？', zh: '您什么时候需要？', es: '¿Para cuándo lo necesita?', fr: 'Pour quand vous le faut-il ?', de: 'Bis wann brauchen Sie es?' },
    { id: 'meeting-ask', cat: 'work',
      ko: '미팅을 잡아도 될까요?', en: 'Could we schedule a meeting?', ja: 'ミーティングを設定してもよろしいでしょうか？', zh: '可以安排一次会议吗？', es: '¿Podríamos agendar una reunión?', fr: 'Pourrions-nous planifier une réunion ?', de: 'Könnten wir ein Meeting vereinbaren?' },
    { id: 'followup', cat: 'work',
      ko: '검토 후에 다시 말씀드리겠습니다.', en: "I'll get back to you after reviewing it.", ja: '確認した後に改めてご連絡いたします。', zh: '我看过后再回复您。', es: 'Le responderé después de revisarlo.', fr: "Je reviens vers vous après l'avoir examiné.", de: 'Ich melde mich nach der Prüfung bei Ihnen.' },
    { id: 'goodwork', cat: 'work',
      ko: '수고하셨습니다.', en: 'Great work today.', ja: 'お疲れさまでした。', zh: '辛苦了。', es: 'Buen trabajo.', fr: 'Bon travail.', de: 'Gute Arbeit.' },

    /* ── 긴급 ─────────────────────────────── */
    { id: 'help', cat: 'emergency',
      ko: '도와주세요!', en: 'Help!', ja: '助けてください！', zh: '请帮帮我！', es: '¡Ayuda!', fr: "À l'aide !", de: 'Hilfe!' },
    { id: 'hospital', cat: 'emergency',
      ko: '병원에 가야 해요.', en: 'I need to go to the hospital.', ja: '病院に行く必要があります。', zh: '我得去医院。', es: 'Tengo que ir al hospital.', fr: "Je dois aller à l'hôpital.", de: 'Ich muss ins Krankenhaus.' },
    { id: 'police', cat: 'emergency',
      ko: '경찰을 불러 주세요.', en: 'Please call the police.', ja: '警察を呼んでください。', zh: '请叫警察。', es: 'Llame a la policía, por favor.', fr: "Appelez la police, s'il vous plaît.", de: 'Bitte rufen Sie die Polizei.' },
    { id: 'passport', cat: 'emergency',
      ko: '여권을 잃어버렸어요.', en: 'I lost my passport.', ja: 'パスポートをなくしました。', zh: '我的护照丢了。', es: 'Perdí mi pasaporte.', fr: "J'ai perdu mon passeport.", de: 'Ich habe meinen Reisepass verloren.' },
    { id: 'allergy', cat: 'emergency',
      ko: '알레르기가 있어요.', en: 'I have an allergy.', ja: 'アレルギーがあります。', zh: '我有过敏。', es: 'Tengo una alergia.', fr: "J'ai une allergie.", de: 'Ich habe eine Allergie.' },
    { id: 'meds', cat: 'emergency',
      ko: '이 약을 복용하고 있어요.', en: "I'm taking this medication.", ja: 'この薬を服用しています。', zh: '我在吃这个药。', es: 'Estoy tomando este medicamento.', fr: 'Je prends ce médicament.', de: 'Ich nehme dieses Medikament.' },
    { id: 'embassy', cat: 'emergency',
      ko: '한국 대사관에 연락하고 싶어요.', en: "I'd like to contact the Korean embassy.", ja: '韓国大使館に連絡したいです。', zh: '我想联系韩国大使馆。', es: 'Quiero contactar con la embajada de Corea.', fr: "Je voudrais contacter l'ambassade de Corée.", de: 'Ich möchte die koreanische Botschaft kontaktieren.' },
    { id: 'water', cat: 'emergency',
      ko: '물이 필요해요.', en: 'I need water.', ja: '水が必要です。', zh: '我需要水。', es: 'Necesito agua.', fr: "J'ai besoin d'eau.", de: 'Ich brauche Wasser.' }
  ];

  window.SAYIT_LANGS = LANGS;
  window.SAYIT_LANG_ORDER = LANG_ORDER;
  window.SAYIT_CATEGORIES = CATEGORIES;
  window.SAYIT_PHRASES = PHRASES;
})();
