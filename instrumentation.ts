export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureSurveySyncSchedulerStarted } = await import('@/lib/survey-sync');
    ensureSurveySyncSchedulerStarted();
  }
}
