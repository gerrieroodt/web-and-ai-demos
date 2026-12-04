/* /upwork/avatar/ - captions for the demo clips (added from this file so no extra file type is needed) and one-at-a-time playback. No network calls. */
(function () {
  var CUES = {
    "clip-1": [[0.05, 2.2, "Hi, I'm Maya from Fernpost."], [2.54, 5.05, "Every month, we send you one easy houseplant,"], [5.18, 6.2, "potted and ready,"],
      [6.37, 8.55, "with a care card you can actually follow."], [8.84, 9.75, "Pick your light level,"], [9.83, 11.0, "and we'll choose the plant."], [11.2, 12.2, "It's that simple."]],
    "clip-2": [[0.05, 1.5, "Welcome to Tallybird."], [1.63, 4.4, "Snap a photo of any receipt,"], [4.57, 5.85, "and we file it, sort it,"], [5.87, 7.3, "and add it to your monthly report."],
      [7.57, 8.7, "No spreadsheets."], [8.74, 10.3, "No shoebox of paper."], [10.54, 12.68, "Just tidy books, every month."]]
  };
  var vids = Array.prototype.slice.call(document.querySelectorAll("video[data-clip]"));
  vids.forEach(function (v) {
    var list = CUES[v.getAttribute("data-clip")], Cue = window.VTTCue || window.TextTrackCue;
    if (list && v.addTextTrack && Cue) {
      try {
        var t = v.addTextTrack("captions", "English", "en");
        list.forEach(function (c) { t.addCue(new Cue(c[0], c[1], c[2])); });
        t.mode = "showing";
      } catch (e) { /* captions are an extra; the words are printed beside each clip */ }
    }
    v.addEventListener("play", function () { vids.forEach(function (o) { if (o !== v && !o.paused) o.pause(); }); });
  });
})();
