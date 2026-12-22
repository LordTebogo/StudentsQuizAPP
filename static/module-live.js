/* Open the classroom through the selected module and tutor. */
window.openModuleLive = function(code, tutorId) {
  const params = new URLSearchParams({module:code});
  if (tutorId != null && tutorId !== '') params.set('tutor', tutorId);
  location.href = '/live?' + params;
};
