// @lucide/angular is a single 10 MB module that takes several seconds to load in the test runner.
// Loading it here, before any test starts, keeps that cost out of the per-test timeout.
import '@lucide/angular';
