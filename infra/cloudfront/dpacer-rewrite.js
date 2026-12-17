function handler(event) {
  var request = event.request;
  var host = request.headers.host && request.headers.host.value
    ? request.headers.host.value.toLowerCase()
    : '';

  if (host === 'www.dpacer.app') {
    var parts = [];
    var qs = request.querystring;
    for (var key in qs) {
      var item = qs[key];
      if (item.multiValue) {
        for (var i = 0; i < item.multiValue.length; i++) {
          parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(item.multiValue[i].value));
        }
      } else {
        parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(item.value));
      }
    }
    var suffix = parts.length ? '?' + parts.join('&') : '';
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: {
        location: { value: 'https://dpacer.app' + request.uri + suffix }
      }
    };
  }

  var uri = request.uri;
  if (uri.endsWith('/')) {
    request.uri += 'index.html';
  } else if (!uri.split('/').pop().includes('.')) {
    request.uri += '/index.html';
  }

  return request;
}