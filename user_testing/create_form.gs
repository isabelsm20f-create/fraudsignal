/**
 * FraudSignal user-testing questionnaire: builds the Google Form, its response Sheet and a Summary tab.
 *
 * How to run (once, about 2 minutes):
 *   1. Open https://script.google.com while signed in to the Google account that should own the form.
 *   2. New project → paste this whole file over the sample code → Save.
 *   3. Choose the function createFraudSignalForm → Run → allow the permissions Google asks for
 *      (Forms and Sheets in your own Drive only).
 *   4. Open "Execution log": it prints the link to share, the edit link and the Sheet link.
 *
 * Privacy: no sign-in required, no email collected, no name or personal question. The form tells testers not
 * to describe any real fraud they experienced. Respondents never see the owner's email address.
 */
function createFraudSignalForm() {
  var SITE = 'https://isabelsm20f-create.github.io/fraudsignal/';
  var form = FormApp.create('FraudSignal: website test (about 4 minutes) · Prueba del sitio (unos 4 minutos)');

  form.setDescription(
    'Thank you for testing FraudSignal, a student research website about fraud reports to U.S. agencies ' +
    '(MS Business Analytics, Gonzaga University). The questionnaire is anonymous: it collects no name, email or ' +
    'personal details. Please do not describe any real fraud or personal situation in your answers.\n\n' +
    'Open the site in another tab: ' + SITE + '\n\n' +
    'Gracias por probar FraudSignal, un sitio web de investigación estudiantil sobre los reportes de fraude a ' +
    'agencias de EE. UU. El cuestionario es anónimo: no recoge nombre, correo ni datos personales. Por favor, no ' +
    'describa ningún fraude real ni su situación personal en las respuestas.');
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);   // true would force a Google sign-in
  form.setAllowResponseEdits(false);
  form.setShowLinkToRespondAgain(false);
  form.setProgressBar(true);
  form.setConfirmationMessage('Thank you! Your answers help improve FraudSignal. · ¡Gracias! Sus respuestas ayudan a mejorar FraudSignal.');

  // ---- 1. About the visit
  form.addSectionHeaderItem().setTitle('1. Your visit · Su visita');
  form.addMultipleChoiceItem().setTitle('Which language did you mainly use? · ¿Qué idioma usó principalmente?')
    .setChoiceValues(['English', 'Español', 'Both · Ambos']).setRequired(true);
  form.addMultipleChoiceItem().setTitle('Which device did you use? · ¿Qué dispositivo usó?')
    .setChoiceValues(['Phone · Teléfono', 'Tablet · Tableta', 'Laptop or desktop · Computadora']).setRequired(true);
  form.addMultipleChoiceItem().setTitle('Which best describes you? · ¿Qué le describe mejor?')
    .setChoiceValues(['Member of the public · Público general', 'Student · Estudiante',
      'Finance, risk or compliance professional · Profesional de finanzas, riesgo o cumplimiento',
      'Researcher, journalist or educator · Investigador, periodista o docente'])
    .showOtherOption(true).setRequired(true);

  // ---- 2. Tasks
  form.addPageBreakItem().setTitle('2. Short tasks · Tareas breves')
    .setHelpText('Try each task on the website, then say how it went. · Intente cada tarea en el sitio y diga cómo le fue.');
  form.addGridItem().setTitle('How did each task go? · ¿Cómo le fue con cada tarea?')
    .setRows([
      'A. Find the number of fraud complaints the FBI recorded for a state of your choice in the latest year · Encuentre cuántas quejas por fraude registró el FBI en un estado de su elección el último año',
      'B. Find what to do if someone sent money to a scammer · Encuentre qué hacer si alguien envió dinero a un estafador',
      'C. Compare two banks or payment apps · Compare dos bancos o aplicaciones de pago',
      'D. Find the newest FBI scam warning · Encuentre la alerta del FBI más reciente',
      'E. Switch the site to the other language and back · Cambie el sitio al otro idioma y vuelva'])
    .setColumns(['Easily · Fácilmente', 'With some difficulty · Con alguna dificultad', 'Could not do it · No pude', 'Did not try · No lo intenté'])
    .setRequired(true);

  // ---- 3. Ratings
  form.addPageBreakItem().setTitle('3. Your opinion · Su opinión');
  form.addGridItem().setTitle('How much do you agree? · ¿Qué tan de acuerdo está?')
    .setRows([
      'It was easy to find my way around · Fue fácil orientarme',
      'The visual design is clear and pleasant · El diseño visual es claro y agradable',
      'The charts and map are easy to understand · Los gráficos y el mapa son fáciles de entender',
      'The information is useful to me · La información me resulta útil',
      'I trust the information (sources and limits are clear) · Confío en la información (las fuentes y los límites son claros)'])
    .setColumns(['1 Strongly disagree · Muy en desacuerdo', '2', '3', '4', '5 Strongly agree · Muy de acuerdo'])
    .setRequired(true);
  form.addScaleItem().setTitle('If you used a phone: how well did the site work on it? · Si usó un teléfono: ¿qué tan bien funcionó el sitio?')
    .setHelpText('Skip if you did not use a phone. · Omita si no usó un teléfono.')
    .setBounds(1, 5).setLabels('Poorly · Mal', 'Very well · Muy bien');
  form.addScaleItem().setTitle('If you read the Spanish version: how natural and clear was the Spanish? · Si leyó la versión en español: ¿qué tan natural y claro era el español?')
    .setHelpText('Skip if you did not read it in Spanish. · Omita si no lo leyó en español.')
    .setBounds(1, 5).setLabels('Unnatural · Poco natural', 'Very natural · Muy natural');
  form.addScaleItem().setTitle('Overall, how would you rate FraudSignal? · En general, ¿cómo calificaría FraudSignal?')
    .setBounds(1, 5).setLabels('Poor · Malo', 'Excellent · Excelente').setRequired(true);

  // ---- 4. Open feedback
  form.addPageBreakItem().setTitle('4. Comments (optional) · Comentarios (opcional)')
    .setHelpText('Please do not include names, contact details or personal fraud experiences. · Por favor no incluya nombres, datos de contacto ni experiencias personales de fraude.');
  form.addParagraphTextItem().setTitle('What was most useful? · ¿Qué fue lo más útil?');
  form.addParagraphTextItem().setTitle('What was confusing, or what should be improved? · ¿Qué fue confuso o qué debería mejorarse?');
  form.addParagraphTextItem().setTitle('Did you notice any errors (text, translation, numbers, broken links)? · ¿Notó algún error (texto, traducción, cifras, enlaces rotos)?');

  // ---- Responses → Google Sheet, plus a Summary tab that updates itself
  var ss = SpreadsheetApp.create('FraudSignal user testing: responses');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  addSummarySheet_(ss);
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());

  var url = form.getPublishedUrl();
  var shortUrl = url;
  try { shortUrl = form.shortenFormUrl(url); } catch (e) { /* the long link works too */ }
  Logger.log('Share this link with testers: ' + shortUrl);
  Logger.log('Full link: ' + url);
  Logger.log('Edit the form: ' + form.getEditUrl());
  Logger.log('Responses sheet: ' + ss.getUrl());
}

/** Summary tab: counts per task outcome and mean ratings, found by column header so it survives edits. */
function addSummarySheet_(ss) {
  var resp = ss.getSheets().filter(function (s) { return /Form Responses|Respuestas/.test(s.getName()); })[0] || ss.getSheets()[0];
  var R = "'" + resp.getName() + "'";
  var sum = ss.insertSheet('Summary');
  var col = function (header) { return 'INDEX(' + R + '!A2:ZZ,0,MATCH("' + header.replace(/"/g, '""') + '",' + R + '!1:1,0))'; };
  var headers = resp.getLastColumn() ? resp.getRange(1, 1, 1, resp.getLastColumn()).getValues()[0] : [];
  if (!headers.filter(String).length) Logger.log('The response sheet has no headers yet: after the first response, run rebuildSummary.');
  var rows = [['FraudSignal user testing: summary (updates automatically)', '', '', '', ''],
              ['Responses', '=COUNTA(' + R + '!A2:A)', '', '', ''], ['', '', '', '', ''],
              ['Task', 'Easily', 'With some difficulty', 'Could not do it', 'Did not try']];
  headers.forEach(function (h) {
    if (/^How did each task go/.test(h)) {
      var task = h.replace(/^.*\[(.*)\]$/, '$1').split(' · ')[0];
      rows.push([task].concat(['Easily', 'With some difficulty', 'Could not do it', 'Did not try'].map(function (v) {
        return '=COUNTIF(' + col(h) + ',"' + v + '*")'; })));
    }
  });
  rows.push(['', '', '', '', ''], ['Rating (1-5)', 'Mean', 'Answers', '', '']);
  headers.forEach(function (h) {
    if (/^How much do you agree/.test(h) || /^If you used a phone|^If you read the Spanish|^Overall/.test(h)) {
      var name = (/\[(.*)\]$/.test(h) ? h.replace(/^.*\[(.*)\]$/, '$1') : h).split(' · ')[0];
      var c = col(h);
      rows.push([name, '=IFERROR(AVERAGE(ARRAYFORMULA(IFERROR(VALUE(LEFT(' + c + ',1))))),"")', '=COUNTA(' + c + ')', '', '']);
    }
  });
  sum.getRange(1, 1, rows.length, 5).setValues(rows);
  sum.getRange('A1').setFontWeight('bold').setFontSize(13);
  sum.getRange('A4:E4').setFontWeight('bold');
  sum.setColumnWidth(1, 520);
}

/** Rebuild the Summary tab (for example after editing questions, or if it was created before any headers existed). */
function rebuildSummary() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var old = ss.getSheetByName('Summary');
  if (old) ss.deleteSheet(old);
  addSummarySheet_(ss);
}
