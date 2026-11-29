// CloudFront Function (cloudfront-js-2.0, viewer request), associated only with the default
// behavior (/*). A path whose last segment has no file extension is an SPA route, so it is
// rewritten to /index.html. /api/* never reaches this function.
function handler(event) {
  var request = event.request;
  var segments = request.uri.split('/');
  var last = segments[segments.length - 1];
  if (last.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}
