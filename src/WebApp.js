function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('代車管理システム')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function includeHtml_(fileName) {
  return HtmlService.createHtmlOutputFromFile(fileName).getContent();
}
