package app.notoz.android;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Process;

/**
 * ProcessPhoenix-style trampoline activity running in its own ":phoenix" process.
 * Safely kills the main Notoz process after an OTA bundle is committed and immediately
 * cold-relaunches MainActivity from the foreground (compliant with Android 10-16 BAL rules).
 */
public class PhoenixRestartActivity extends Activity {

    public static final String EXTRA_MAIN_PID = "extra_main_pid";
    public static final String EXTRA_RESTART_INTENT = "extra_restart_intent";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        int mainPid = getIntent() != null ? getIntent().getIntExtra(EXTRA_MAIN_PID, -1) : -1;
        Intent restartIntent = null;
        if (getIntent() != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                restartIntent = getIntent().getParcelableExtra(EXTRA_RESTART_INTENT, Intent.class);
            } else {
                @SuppressWarnings("deprecation")
                Intent legacyIntent = getIntent().getParcelableExtra(EXTRA_RESTART_INTENT);
                restartIntent = legacyIntent;
            }
        }

        if (restartIntent == null) {
            restartIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (restartIntent == null) {
                restartIntent = new Intent(this, MainActivity.class);
            }
            restartIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        }

        if (mainPid > 0 && mainPid != Process.myPid()) {
            Process.killProcess(mainPid);
        }

        startActivity(restartIntent);
        finish();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0);
        } else {
            @SuppressWarnings("deprecation")
            Runnable noAnim = () -> overridePendingTransition(0, 0);
            noAnim.run();
        }
        Runtime.getRuntime().exit(0);
    }
}
