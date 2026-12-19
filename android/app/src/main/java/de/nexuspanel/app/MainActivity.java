package de.nexuspanel.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.text.InputType;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.List;

/**
 * NexusPanel Android App (Handy & Tablet):
 * - Multi-Server-Profile (Name, IP/URL, Benutzername, Passwort im Android Keystore verschluesselt)
 * - Biometrischer Fingerabdruck-/Gesichts-Login (BiometricPrompt) fuer entsperrten Auto-Login
 * - Responsive UI fuer Smartphones (1 Spalte) & Tablets / Querformat (zentriertes 2-Spalten-Grid)
 * - Hintergrund-Benachrichtigungen bei Abstuerzen, Fehlern & Panel-Ausfaellen
 * - In-App-Updater ueber GitHub Releases (android-v*)
 */
public class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int NOTIF_PERM_REQUEST = 1002;

    private static final int COLOR_NIGHT = Color.parseColor("#121822");
    private static final int COLOR_RACK = Color.parseColor("#19212E");
    private static final int COLOR_RACK_2 = Color.parseColor("#212B3B");
    private static final int COLOR_SEAM = Color.parseColor("#2C3749");
    private static final int COLOR_INK = Color.parseColor("#E4E8EF");
    private static final int COLOR_DIM = Color.parseColor("#8C97AB");
    private static final int COLOR_AMBER = Color.parseColor("#F2A93B");
    private static final int COLOR_AMBER_INK = Color.parseColor("#1F1606");
    private static final int COLOR_DANGER = Color.parseColor("#E5484D");

    private ProfileStore store;
    private NotificationSettings notifSettings;
    private FrameLayout rootLayout;
    private FrameLayout pickerWrapper;
    private LinearLayout pickerView;
    private LinearLayout serverListContainer;
    private LinearLayout webContainer;
    private LinearLayout lockView;
    private TextView activeServerTitle;
    private ProgressBar progressBar;
    private WebView webView;

    private ProfileStore.ServerProfile activeProfile;
    private boolean unlocked = false;
    private long lastBiometricSuccessMs = 0L;
    private boolean biometricPromptActive = false;
    private String pendingProfileId = null;
    private ValueCallback<Uri[]> fileUploadCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        store = new ProfileStore(this);
        notifSettings = new NotificationSettings(this);
        NotificationHelper.ensureChannels(this);

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(COLOR_NIGHT);
        rootLayout.setFitsSystemWindows(true);
        rootLayout.setOnApplyWindowInsetsListener((v, insets) -> {
            int top, bottom, left, right;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                );
                top = bars.top;
                bottom = bars.bottom;
                left = bars.left;
                right = bars.right;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
                left = insets.getSystemWindowInsetLeft();
                right = insets.getSystemWindowInsetRight();
            }
            v.setPadding(left, top, right, bottom);
            return insets;
        });
        setContentView(rootLayout);

        buildPickerView();
        buildWebContainer();
        buildLockView();

        rootLayout.addView(webContainer);
        rootLayout.addView(pickerWrapper);
        rootLayout.addView(lockView);

        if (notifSettings.isEnabled()) {
            requestNotificationPermissionIfNeeded();
            ServerMonitorJobService.reschedule(this);
        }

        // Still auf neue App-Version bei GitHub Releases pruefen
        AppUpdater.checkForUpdate(this, true);

        pendingProfileId = getIntent() != null
                ? getIntent().getStringExtra(NotificationHelper.EXTRA_PROFILE_ID)
                : null;

        if (notifSettings.isBiometricLoginEnabled() && !unlocked) {
            showLockScreen();
            triggerBiometricUnlock();
        } else {
            unlocked = true;
            lockView.setVisibility(View.GONE);
            proceedAfterUnlock();
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyResponsivePickerBounds();
        if (pickerWrapper.getVisibility() == View.VISIBLE) {
            refreshServerList();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        String pid = intent.getStringExtra(NotificationHelper.EXTRA_PROFILE_ID);
        if (pid != null && !pid.isEmpty()) {
            if (!unlocked && notifSettings.isBiometricLoginEnabled()) {
                pendingProfileId = pid;
                showLockScreen();
                triggerBiometricUnlock();
                return;
            }
            for (ProfileStore.ServerProfile p : store.loadAll()) {
                if (p.id.equals(pid)) {
                    connectToProfile(p);
                    break;
                }
            }
        }
    }

    private boolean isWideLayout() {
        return getResources().getConfiguration().screenWidthDp >= 600;
    }

    private void proceedAfterUnlock() {
        List<ProfileStore.ServerProfile> profiles = store.loadAll();
        if (profiles.isEmpty()) {
            showPicker();
            openProfileDialog(null);
            return;
        }
        String targetId = (pendingProfileId != null && !pendingProfileId.isEmpty())
                ? pendingProfileId
                : store.getLastProfileId();
        pendingProfileId = null;

        ProfileStore.ServerProfile target = null;
        if (targetId != null) {
            for (ProfileStore.ServerProfile p : profiles) {
                if (p.id.equals(targetId)) {
                    target = p;
                    break;
                }
            }
        }
        if (target != null) {
            connectToProfile(target);
        } else {
            showPicker();
        }
    }

    private void buildLockView() {
        lockView = new LinearLayout(this);
        lockView.setOrientation(LinearLayout.VERTICAL);
        lockView.setGravity(Gravity.CENTER);
        lockView.setBackgroundColor(COLOR_NIGHT);
        lockView.setPadding(dp(28), dp(28), dp(28), dp(28));
        lockView.setVisibility(View.GONE);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setBackground(roundedBox(COLOR_RACK, COLOR_SEAM, 16));
        card.setPadding(dp(24), dp(28), dp(24), dp(24));

        TextView icon = new TextView(this);
        icon.setText("🔒");
        icon.setTextSize(TypedValue.COMPLEX_UNIT_SP, 40);
        icon.setGravity(Gravity.CENTER);
        card.addView(icon);

        TextView title = new TextView(this);
        title.setText("NexusPanel");
        title.setTextColor(COLOR_INK);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams tLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tLp.topMargin = dp(12);
        card.addView(title, tLp);

        TextView hint = new TextView(this);
        hint.setText("Entsperre die App per Fingerabdruck, Gesichtserkennung oder Geräte-PIN, um dich automatisch anzumelden.");
        hint.setTextColor(COLOR_DIM);
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        hint.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hLp.topMargin = dp(8);
        hLp.bottomMargin = dp(22);
        card.addView(hint, hLp);

        Button unlockBtn = new Button(this);
        unlockBtn.setText("Mit Fingerabdruck anmelden");
        unlockBtn.setTextColor(COLOR_AMBER_INK);
        unlockBtn.setTypeface(Typeface.DEFAULT_BOLD);
        unlockBtn.setAllCaps(false);
        unlockBtn.setBackground(roundedBox(COLOR_AMBER, 0, 10));
        unlockBtn.setPadding(dp(20), dp(14), dp(20), dp(14));
        unlockBtn.setOnClickListener(v -> triggerBiometricUnlock());
        card.addView(unlockBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                dp(340), ViewGroup.LayoutParams.WRAP_CONTENT);
        lockView.addView(card, cardLp);
    }

    private void showLockScreen() {
        webContainer.setVisibility(View.GONE);
        pickerWrapper.setVisibility(View.GONE);
        lockView.setVisibility(View.VISIBLE);
    }

    private void triggerBiometricUnlock() {
        runBiometricPrompt(
                "NexusPanel Anmeldung",
                "Mit Fingerabdruck oder Geräte-PIN fortfahren",
                () -> {
                    unlocked = true;
                    lastBiometricSuccessMs = System.currentTimeMillis();
                    lockView.setVisibility(View.GONE);
                    proceedAfterUnlock();
                }
        );
    }

    private void runBiometricPrompt(String title, String subtitle, Runnable onSuccess) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            onSuccess.run();
            return;
        }
        if (biometricPromptActive) return;
        biometricPromptActive = true;
        try {
            BiometricPrompt.Builder builder = new BiometricPrompt.Builder(this)
                    .setTitle(title)
                    .setSubtitle(subtitle);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setAllowedAuthenticators(
                        BiometricManager.Authenticators.BIOMETRIC_STRONG
                                | BiometricManager.Authenticators.BIOMETRIC_WEAK
                                | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                );
            } else {
                builder.setNegativeButton("Abbrechen", getMainExecutor(), (d, w) -> biometricPromptActive = false);
            }

            BiometricPrompt prompt = builder.build();
            prompt.authenticate(
                    new CancellationSignal(),
                    getMainExecutor(),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            biometricPromptActive = false;
                            lastBiometricSuccessMs = System.currentTimeMillis();
                            onSuccess.run();
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence errString) {
                            biometricPromptActive = false;
                            if (errorCode != BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED
                                    && errorCode != BiometricPrompt.BIOMETRIC_ERROR_CANCELED) {
                                Toast.makeText(MainActivity.this, errString, Toast.LENGTH_SHORT).show();
                            }
                        }

                        @Override
                        public void onAuthenticationFailed() {
                            // System zeigt selbst Feedback, Prompt bleibt offen
                        }
                    }
            );
        } catch (Exception e) {
            biometricPromptActive = false;
            Toast.makeText(this, "Biometrie nicht verfügbar – fahre direkt fort.", Toast.LENGTH_SHORT).show();
            onSuccess.run();
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF_PERM_REQUEST);
            }
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    private GradientDrawable roundedBox(int fillColor, int strokeColor, int radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fillColor);
        d.setCornerRadius(dp(radiusDp));
        if (strokeColor != 0) {
            d.setStroke(dp(1), strokeColor);
        }
        return d;
    }

    private void buildPickerView() {
        pickerWrapper = new FrameLayout(this);
        pickerWrapper.setBackgroundColor(COLOR_NIGHT);

        pickerView = new LinearLayout(this);
        pickerView.setOrientation(LinearLayout.VERTICAL);
        pickerView.setBackgroundColor(COLOR_NIGHT);
        pickerView.setPadding(dp(20), dp(22), dp(20), dp(20));

        LinearLayout headerRow = new LinearLayout(this);
        headerRow.setOrientation(LinearLayout.HORIZONTAL);
        headerRow.setGravity(Gravity.CENTER_VERTICAL);

        TextView title = new TextView(this);
        title.setText("NexusPanel");
        title.setTextColor(COLOR_INK);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        headerRow.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button updateBtn = makeSmallButton("Update", COLOR_RACK_2, COLOR_INK);
        updateBtn.setOnClickListener(v -> AppUpdater.checkForUpdate(this, false));
        headerRow.addView(updateBtn);

        Button settingsBtn = makeSmallButton("⚙", COLOR_RACK_2, COLOR_AMBER);
        LinearLayout.LayoutParams sbLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sbLp.leftMargin = dp(6);
        settingsBtn.setOnClickListener(v -> openAppSettingsDialog());
        headerRow.addView(settingsBtn, sbLp);

        pickerView.addView(headerRow);

        TextView subtitle = new TextView(this);
        subtitle.setText("v" + AppUpdater.getCurrentVersion(this) + "  •  Wähle einen Server oder füge ein neues Panel hinzu.");
        subtitle.setTextColor(COLOR_DIM);
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(4);
        subLp.bottomMargin = dp(18);
        pickerView.addView(subtitle, subLp);

        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        serverListContainer = new LinearLayout(this);
        serverListContainer.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(serverListContainer);
        pickerView.addView(scroll, scrollLp);

        Button addBtn = new Button(this);
        addBtn.setText("+ Server hinzufügen");
        addBtn.setTextColor(COLOR_AMBER_INK);
        addBtn.setTypeface(Typeface.DEFAULT_BOLD);
        addBtn.setAllCaps(false);
        addBtn.setBackground(roundedBox(COLOR_AMBER, 0, 10));
        addBtn.setPadding(dp(16), dp(14), dp(16), dp(14));
        LinearLayout.LayoutParams addLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        addLp.topMargin = dp(14);
        addBtn.setOnClickListener(v -> openProfileDialog(null));
        pickerView.addView(addBtn, addLp);

        pickerWrapper.addView(pickerView);
        applyResponsivePickerBounds();
    }

    private void applyResponsivePickerBounds() {
        FrameLayout.LayoutParams lp = isWideLayout()
                ? new FrameLayout.LayoutParams(dp(760), ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER_HORIZONTAL)
                : new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        pickerView.setLayoutParams(lp);
    }

    private void refreshServerList() {
        serverListContainer.removeAllViews();
        List<ProfileStore.ServerProfile> profiles = store.loadAll();

        if (profiles.isEmpty()) {
            TextView empty = new TextView(this);
            empty.setText("Noch keine Server gespeichert.\nTippe unten auf „+ Server hinzufügen“, um dein erstes Panel einzurichten.");
            empty.setTextColor(COLOR_DIM);
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(16), dp(40), dp(16), dp(40));
            serverListContainer.addView(empty);
            return;
        }

        boolean twoColumns = isWideLayout() && profiles.size() > 1;
        if (!twoColumns) {
            for (ProfileStore.ServerProfile profile : profiles) {
                LinearLayout card = buildServerCard(profile);
                LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                cardLp.bottomMargin = dp(12);
                serverListContainer.addView(card, cardLp);
            }
            return;
        }

        // Tablet / Querformat: sauberes 2-Spalten-Grid
        for (int i = 0; i < profiles.size(); i += 2) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rowLp.bottomMargin = dp(12);

            LinearLayout leftCard = buildServerCard(profiles.get(i));
            LinearLayout.LayoutParams leftLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
            leftLp.rightMargin = dp(6);
            row.addView(leftCard, leftLp);

            if (i + 1 < profiles.size()) {
                LinearLayout rightCard = buildServerCard(profiles.get(i + 1));
                LinearLayout.LayoutParams rightLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
                rightLp.leftMargin = dp(6);
                row.addView(rightCard, rightLp);
            } else {
                View spacer = new View(this);
                LinearLayout.LayoutParams spLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
                spLp.leftMargin = dp(6);
                row.addView(spacer, spLp);
            }
            serverListContainer.addView(row, rowLp);
        }
    }

    private LinearLayout buildServerCard(ProfileStore.ServerProfile profile) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(roundedBox(COLOR_RACK, COLOR_SEAM, 12));
        card.setPadding(dp(16), dp(14), dp(16), dp(12));

        TextView nameTv = new TextView(this);
        nameTv.setText(profile.name.isEmpty() ? profile.url : profile.name);
        nameTv.setTextColor(COLOR_INK);
        nameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        nameTv.setTypeface(Typeface.DEFAULT_BOLD);
        nameTv.setSingleLine(true);
        nameTv.setEllipsize(TextUtils.TruncateAt.END);
        card.addView(nameTv);

        TextView urlTv = new TextView(this);
        urlTv.setText(profile.url);
        urlTv.setTextColor(COLOR_DIM);
        urlTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        urlTv.setTypeface(Typeface.MONOSPACE);
        urlTv.setSingleLine(true);
        urlTv.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams urlLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        urlLp.topMargin = dp(3);
        card.addView(urlTv, urlLp);

        if (!profile.username.isEmpty()) {
            TextView userTv = new TextView(this);
            String lockHint = notifSettings.isBiometricLoginEnabled() ? "  •  🔒 Fingerabdruck" : "  •  Auto-Login";
            userTv.setText("Benutzer: " + profile.username + (profile.password.isEmpty() ? "" : lockHint));
            userTv.setTextColor(COLOR_AMBER);
            userTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            LinearLayout.LayoutParams userLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            userLp.topMargin = dp(4);
            card.addView(userTv, userLp);
        }

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.END);
        LinearLayout.LayoutParams actLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actLp.topMargin = dp(12);

        Button editBtn = makeSmallButton("Bearbeiten", COLOR_RACK_2, COLOR_INK);
        editBtn.setOnClickListener(v -> openProfileDialog(profile));
        actions.addView(editBtn);

        Button delBtn = makeSmallButton("Löschen", COLOR_RACK_2, COLOR_DANGER);
        LinearLayout.LayoutParams delLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        delLp.leftMargin = dp(8);
        delBtn.setOnClickListener(v -> confirmDelete(profile));
        actions.addView(delBtn, delLp);

        Button openBtn = makeSmallButton("Öffnen", COLOR_AMBER, COLOR_AMBER_INK);
        LinearLayout.LayoutParams openLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        openLp.leftMargin = dp(8);
        openBtn.setOnClickListener(v -> connectToProfile(profile));
        actions.addView(openBtn, openLp);

        card.addView(actions, actLp);
        card.setOnClickListener(v -> connectToProfile(profile));
        return card;
    }

    private Button makeSmallButton(String label, int bg, int fg) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextColor(fg);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        b.setAllCaps(false);
        b.setBackground(roundedBox(bg, COLOR_SEAM, 8));
        b.setPadding(dp(12), dp(8), dp(12), dp(8));
        b.setMinimumHeight(dp(36));
        b.setMinHeight(dp(36));
        b.setMinimumWidth(0);
        b.setMinWidth(0);
        return b;
    }

    private void openProfileDialog(ProfileStore.ServerProfile existing) {
        ScrollView scroll = new ScrollView(this);
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(20), dp(12), dp(20), dp(4));
        scroll.addView(form);

        EditText nameInput = makeField("Name (z. B. Hauptserver)", InputType.TYPE_CLASS_TEXT,
                existing != null ? existing.name : "");
        EditText urlInput = makeField("IP oder Adresse (z. B. https://nxp.brogameryt.de)",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI,
                existing != null ? existing.url : "");
        EditText userInput = makeField("Benutzername (optional)", InputType.TYPE_CLASS_TEXT,
                existing != null ? existing.username : "");
        EditText passInput = makeField("Passwort (optional, verschlüsselt)",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD,
                existing != null ? existing.password : "");

        form.addView(makeLabel("Server-Name"));
        form.addView(nameInput);
        form.addView(makeLabel("IP / Panel-Adresse"));
        form.addView(urlInput);
        form.addView(makeLabel("Benutzername (für Auto-Login)"));
        form.addView(userInput);
        form.addView(makeLabel("Passwort (für Auto-Login)"));
        form.addView(passInput);

        AlertDialog dialog = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(existing == null ? "Server hinzufügen" : "Server bearbeiten")
                .setView(scroll)
                .setNegativeButton("Abbrechen", null)
                .setPositiveButton("Speichern & Öffnen", null)
                .create();

        dialog.setOnShowListener(d -> {
            Button ok = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
            ok.setOnClickListener(v -> {
                String rawUrl = urlInput.getText().toString().trim();
                if (rawUrl.isEmpty()) {
                    Toast.makeText(this, "Bitte eine IP oder URL eingeben.", Toast.LENGTH_SHORT).show();
                    return;
                }
                String name = nameInput.getText().toString().trim();
                if (name.isEmpty()) {
                    name = rawUrl.replaceFirst("^https?://", "");
                }
                ProfileStore.ServerProfile profile = new ProfileStore.ServerProfile(
                        existing != null ? existing.id : null,
                        name,
                        rawUrl,
                        userInput.getText().toString().trim(),
                        passInput.getText().toString()
                );
                store.upsert(profile);
                dialog.dismiss();
                refreshServerList();
                connectToProfile(profile);
            });
        });

        dialog.show();
    }

    private TextView makeLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(COLOR_DIM);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        lp.bottomMargin = dp(3);
        tv.setLayoutParams(lp);
        return tv;
    }

    private EditText makeField(String hint, int inputType, String value) {
        EditText et = new EditText(this);
        et.setHint(hint);
        et.setHintTextColor(COLOR_DIM);
        et.setTextColor(COLOR_INK);
        et.setInputType(inputType);
        et.setSingleLine(true);
        et.setText(value);
        et.setBackground(roundedBox(COLOR_RACK_2, COLOR_SEAM, 8));
        et.setPadding(dp(12), dp(10), dp(12), dp(10));
        return et;
    }

    private void openAppSettingsDialog() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(12), dp(20), dp(8));
        scroll.addView(box);

        TextView secHeader = makeLabel("SICHERHEIT & LOGIN");
        secHeader.setTextColor(COLOR_AMBER);
        secHeader.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(secHeader);

        Switch swBio = makeSwitch("🔒 Fingerabdruck-Login / App-Sperre (schützt gespeicherte Zugangsdaten)", notifSettings.isBiometricLoginEnabled());
        box.addView(swBio);

        TextView notifHeader = makeLabel("BENACHRICHTIGUNGEN");
        notifHeader.setTextColor(COLOR_AMBER);
        notifHeader.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(notifHeader);

        Switch swEnabled = makeSwitch("Benachrichtigungen aktivieren", notifSettings.isEnabled());
        Switch swCrash = makeSwitch("Bei Abstürzen & Fehlern (crashed / error)", notifSettings.isNotifyOnCrash());
        Switch swDown = makeSwitch("Wenn Panel nicht erreichbar ist", notifSettings.isNotifyOnPanelDown());
        Switch swOffline = makeSwitch("Wenn laufender Server offline geht", notifSettings.isNotifyOnOffline());
        Switch swOnline = makeSwitch("Wenn Server startet / wieder online ist", notifSettings.isNotifyOnOnline());

        box.addView(swEnabled);
        box.addView(swCrash);
        box.addView(swDown);
        box.addView(swOffline);
        box.addView(swOnline);

        box.addView(makeLabel("Prüf-Intervall im Hintergrund"));
        Spinner intervalSpinner = new Spinner(this);
        final int[] intervals = new int[]{15, 30, 60};
        String[] labels = new String[]{"Alle 15 Minuten (empfohlen)", "Alle 30 Minuten", "Alle 60 Minuten"};
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, labels);
        intervalSpinner.setAdapter(adapter);
        int cur = notifSettings.getIntervalMinutes();
        int selIdx = cur >= 60 ? 2 : (cur >= 30 ? 1 : 0);
        intervalSpinner.setSelection(selIdx);
        box.addView(intervalSpinner);

        LinearLayout testRow = new LinearLayout(this);
        testRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams trLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        trLp.topMargin = dp(14);

        Button testBtn = makeSmallButton("Test-Alarm", COLOR_RACK_2, COLOR_AMBER);
        testBtn.setOnClickListener(v -> {
            requestNotificationPermissionIfNeeded();
            NotificationHelper.notify(
                    this,
                    activeProfile != null ? activeProfile.id : null,
                    "NexusPanel Test-Alarm",
                    "Benachrichtigungen funktionieren einwandfrei.",
                    true
            );
            Toast.makeText(this, "Test-Benachrichtigung gesendet.", Toast.LENGTH_SHORT).show();
        });
        testRow.addView(testBtn);

        Button checkNowBtn = makeSmallButton("Jetzt prüfen", COLOR_RACK_2, COLOR_INK);
        LinearLayout.LayoutParams cnLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        cnLp.leftMargin = dp(8);
        checkNowBtn.setOnClickListener(v -> {
            Toast.makeText(this, "Prüfe alle gespeicherten Server…", Toast.LENGTH_SHORT).show();
            new Thread(() -> ServerMonitorJobService.checkAllProfiles(getApplicationContext())).start();
        });
        testRow.addView(checkNowBtn, cnLp);
        box.addView(testRow, trLp);

        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("App-Einstellungen")
                .setView(scroll)
                .setNegativeButton("Abbrechen", null)
                .setPositiveButton("Speichern", (d, w) -> {
                    notifSettings.setBiometricLoginEnabled(swBio.isChecked());
                    boolean en = swEnabled.isChecked();
                    notifSettings.setEnabled(en);
                    notifSettings.setNotifyOnCrash(swCrash.isChecked());
                    notifSettings.setNotifyOnPanelDown(swDown.isChecked());
                    notifSettings.setNotifyOnOffline(swOffline.isChecked());
                    notifSettings.setNotifyOnOnline(swOnline.isChecked());
                    notifSettings.setIntervalMinutes(intervals[intervalSpinner.getSelectedItemPosition()]);
                    if (en) {
                        requestNotificationPermissionIfNeeded();
                    }
                    ServerMonitorJobService.reschedule(this);
                    refreshServerList();
                    Toast.makeText(this, "Einstellungen gespeichert.", Toast.LENGTH_SHORT).show();
                })
                .show();
    }

    private Switch makeSwitch(String label, boolean checked) {
        Switch sw = new Switch(this);
        sw.setText(label);
        sw.setTextColor(COLOR_INK);
        sw.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        sw.setChecked(checked);
        sw.setPadding(0, dp(8), 0, dp(8));
        return sw;
    }

    private void confirmDelete(ProfileStore.ServerProfile profile) {
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Server entfernen")
                .setMessage("„" + profile.name + "“ wirklich aus der App entfernen?")
                .setNegativeButton("Abbrechen", null)
                .setPositiveButton("Löschen", (d, w) -> {
                    store.delete(profile.id);
                    refreshServerList();
                })
                .show();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildWebContainer() {
        webContainer = new LinearLayout(this);
        webContainer.setOrientation(LinearLayout.VERTICAL);
        webContainer.setBackgroundColor(COLOR_NIGHT);

        // Schmale Kopfzeile fuer schnellen Server-Wechsel (Handy & Tablet)
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(COLOR_RACK);
        bar.setPadding(dp(12), dp(6), dp(12), dp(6));

        activeServerTitle = new TextView(this);
        activeServerTitle.setTextColor(COLOR_INK);
        activeServerTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        activeServerTitle.setTypeface(Typeface.DEFAULT_BOLD);
        activeServerTitle.setSingleLine(true);
        activeServerTitle.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        bar.addView(activeServerTitle, titleLp);

        Button settingsBarBtn = makeSmallButton("⚙", COLOR_RACK_2, COLOR_AMBER);
        settingsBarBtn.setOnClickListener(v -> openAppSettingsDialog());
        bar.addView(settingsBarBtn);

        Button reloadBtn = makeSmallButton("↻", COLOR_RACK_2, COLOR_INK);
        LinearLayout.LayoutParams rlLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlLp.leftMargin = dp(6);
        reloadBtn.setOnClickListener(v -> webView.reload());
        bar.addView(reloadBtn, rlLp);

        Button switchBtn = makeSmallButton("Server", COLOR_AMBER, COLOR_AMBER_INK);
        LinearLayout.LayoutParams swLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        swLp.leftMargin = dp(6);
        switchBtn.setOnClickListener(v -> showPicker());
        bar.addView(switchBtn, swLp);

        webContainer.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        webContainer.addView(progressBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        webView = new WebView(this);
        webView.setBackgroundColor(COLOR_NIGHT);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setUserAgentString(settings.getUserAgentString() + " NexusPanelApp/1.0");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        webView.addJavascriptInterface(new AutoLoginBridge(), "NexusApp");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (activeProfile != null && uri.getHost() != null) {
                    Uri base = Uri.parse(activeProfile.url);
                    if (uri.getHost().equalsIgnoreCase(base.getHost())) {
                        return false;
                    }
                }
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                if (host.endsWith("steamcommunity.com") || host.endsWith("steampowered.com")) {
                    return false;
                }
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                tryAutoLogin(view, url);
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                new AlertDialog.Builder(MainActivity.this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                        .setTitle("SSL-Zertifikat nicht vertrauenswürdig")
                        .setMessage("Dieses Panel nutzt ein selbstsigniertes Zertifikat (" + error.getUrl() + "). Trotzdem verbinden?")
                        .setNegativeButton("Abbrechen", (d, w) -> handler.cancel())
                        .setPositiveButton("Trotzdem laden", (d, w) -> handler.proceed())
                        .show();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress < 100) {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                } else {
                    progressBar.setVisibility(View.GONE);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams fileChooserParams) {
                if (fileUploadCallback != null) {
                    fileUploadCallback.onReceiveValue(null);
                }
                fileUploadCallback = filePathCallback;
                try {
                    startActivityForResult(fileChooserParams.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    fileUploadCallback = null;
                    return false;
                }
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) req.addRequestHeader("Cookie", cookies);
                req.addRequestHeader("User-Agent", userAgent);
                String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                req.setTitle(filename);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm != null) {
                    dm.enqueue(req);
                    Toast.makeText(this, "Download gestartet: " + filename, Toast.LENGTH_SHORT).show();
                }
            } catch (Exception e) {
                Toast.makeText(this, "Download fehlgeschlagen: " + e.getMessage(), Toast.LENGTH_SHORT).show();
            }
        });

        webContainer.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
    }

    private final class AutoLoginBridge {
        @JavascriptInterface
        public void onLoginScreenDetected() {
            runOnUiThread(() -> {
                if (activeProfile == null) return;
                if (activeProfile.username.isEmpty() || activeProfile.password.isEmpty()) return;
                if (webContainer.getVisibility() != View.VISIBLE) return;

                boolean recentlyUnlocked = (System.currentTimeMillis() - lastBiometricSuccessMs) < 15_000L;
                if (notifSettings.isBiometricLoginEnabled() && !recentlyUnlocked) {
                    runBiometricPrompt(
                            "Erneut bei NexusPanel anmelden",
                            "Sitzung abgelaufen – mit Fingerabdruck automatisch einloggen",
                            () -> injectAutoLoginFill(webView)
                    );
                } else {
                    injectAutoLoginFill(webView);
                }
            });
        }
    }

    private void tryAutoLogin(WebView view, String url) {
        if (activeProfile == null) return;
        if (activeProfile.username.isEmpty() || activeProfile.password.isEmpty()) return;
        if (url == null) return;

        // Nur auf der eigenen Server-Domain ausfuehren (nicht auf externen Seiten wie Steam)
        try {
            Uri current = Uri.parse(url);
            Uri base = Uri.parse(activeProfile.url);
            if (current.getHost() == null || base.getHost() == null
                    || !current.getHost().equalsIgnoreCase(base.getHost())) {
                return;
            }
        } catch (Exception ignored) {
            return;
        }

        // Dauerhafter SPA-Watcher: erkennt den Login-Screen beim ersten Laden UND nach einem
        // Server-Update / Session-Ablauf (auch ohne Seiten-Reload) und meldet ihn an Android.
        String watcherJs = "(function(){"
                + "if(window.__nxpLoginWatcher)return;"
                + "window.__nxpLoginWatcher=setInterval(function(){"
                + "var u=document.getElementById('login');"
                + "var p=document.getElementById('pw');"
                + "if(u&&p){"
                + "  if(!window.__nxpLoginRequested){"
                + "    window.__nxpLoginRequested=true;"
                + "    if(window.NexusApp&&window.NexusApp.onLoginScreenDetected){"
                + "      window.NexusApp.onLoginScreenDetected();"
                + "    }"
                + "  }"
                + "}else{"
                + "  window.__nxpLoginRequested=false;"
                + "}"
                + "},500);})();";
        view.evaluateJavascript(watcherJs, null);
    }

    private void injectAutoLoginFill(WebView view) {
        if (activeProfile == null || view == null) return;
        if (activeProfile.username.isEmpty() || activeProfile.password.isEmpty()) return;
        String uJson = JSONObject.quote(activeProfile.username);
        String pJson = JSONObject.quote(activeProfile.password);
        String js = "(function(){"
                + "var setVal=function(el,val){if(!el)return;"
                + "var setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;"
                + "setter.call(el,val);"
                + "el.dispatchEvent(new Event('input',{bubbles:true}));"
                + "el.dispatchEvent(new Event('change',{bubbles:true}));};"
                + "var u=document.getElementById('login');"
                + "var p=document.getElementById('pw');"
                + "if(!u||!p)return;"
                + "setVal(u," + uJson + ");setVal(p," + pJson + ");"
                + "setTimeout(function(){"
                + "var btn=document.querySelector('form button[type=\"submit\"],button[type=\"submit\"]');"
                + "if(btn)btn.click();"
                + "},150);})();";
        view.evaluateJavascript(js, null);
    }

    private void connectToProfile(ProfileStore.ServerProfile profile) {
        activeProfile = profile;
        store.setLastProfileId(profile.id);
        activeServerTitle.setText(profile.name.isEmpty() ? profile.url : profile.name);
        pickerWrapper.setVisibility(View.GONE);
        lockView.setVisibility(View.GONE);
        webContainer.setVisibility(View.VISIBLE);
        webView.loadUrl(profile.url);
    }

    private void showPicker() {
        applyResponsivePickerBounds();
        refreshServerList();
        webContainer.setVisibility(View.GONE);
        lockView.setVisibility(View.GONE);
        pickerWrapper.setVisibility(View.VISIBLE);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && fileUploadCallback != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileUploadCallback.onReceiveValue(result);
            fileUploadCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (lockView.getVisibility() == View.VISIBLE) {
            super.onBackPressed();
            return;
        }
        if (webContainer.getVisibility() == View.VISIBLE) {
            if (webView.canGoBack()) {
                webView.goBack();
                return;
            }
            showPicker();
            return;
        }
        super.onBackPressed();
    }
}
