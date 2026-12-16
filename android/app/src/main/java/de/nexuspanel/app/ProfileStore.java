package de.nexuspanel.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Speichert NexusPanel-Serverprofile (Name, IP/URL, Benutzername, Passwort) lokal auf dem Geraet.
 * Passwoerter werden ueber den Android Keystore (AES-256-GCM) verschluesselt abgelegt.
 */
public final class ProfileStore {
    private static final String PREFS_NAME = "nexuspanel_profiles";
    private static final String KEY_PROFILES = "profiles_enc";
    private static final String KEY_LAST_ID = "last_profile_id";
    private static final String KEYSTORE_ALIAS = "nexuspanel_profile_aes";

    public static final class ServerProfile {
        public final String id;
        public final String name;
        public final String url;
        public final String username;
        public final String password;

        public ServerProfile(String id, String name, String url, String username, String password) {
            this.id = (id == null || id.isEmpty()) ? UUID.randomUUID().toString() : id;
            this.name = name != null ? name.trim() : "";
            this.url = normalizeUrl(url);
            this.username = username != null ? username.trim() : "";
            this.password = password != null ? password : "";
        }
    }

    private final SharedPreferences prefs;

    public ProfileStore(Context ctx) {
        this.prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static String normalizeUrl(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.isEmpty()) return "";
        if (!s.startsWith("http://") && !s.startsWith("https://")) {
            // Lokale IPs oder Ports standardmaessig per http://, Domains per https://
            boolean looksLocal = s.matches("^(10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[0-1])\\.|127\\.|localhost).*")
                    || s.matches("^\\d{1,3}(\\.\\d{1,3}){3}(:\\d+)?(/.*)?$");
            s = (looksLocal ? "http://" : "https://") + s;
        }
        while (s.endsWith("/")) {
            s = s.substring(0, s.length() - 1);
        }
        return s;
    }

    public List<ServerProfile> loadAll() {
        List<ServerProfile> list = new ArrayList<>();
        String stored = prefs.getString(KEY_PROFILES, null);
        if (stored == null || stored.isEmpty()) return list;

        String json = decrypt(stored);
        if (json == null) return list;

        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                list.add(new ServerProfile(
                        o.optString("id", ""),
                        o.optString("name", ""),
                        o.optString("url", ""),
                        o.optString("username", ""),
                        o.optString("password", "")
                ));
            }
        } catch (Exception ignored) {
            // Beschaedigte Eintraege ignorieren
        }
        return list;
    }

    public void saveAll(List<ServerProfile> profiles) {
        try {
            JSONArray arr = new JSONArray();
            for (ServerProfile p : profiles) {
                JSONObject o = new JSONObject();
                o.put("id", p.id);
                o.put("name", p.name);
                o.put("url", p.url);
                o.put("username", p.username);
                o.put("password", p.password);
                arr.put(o);
            }
            String enc = encrypt(arr.toString());
            prefs.edit().putString(KEY_PROFILES, enc).apply();
        } catch (Exception ignored) {
            // Ignorieren
        }
    }

    public void upsert(ServerProfile profile) {
        List<ServerProfile> list = loadAll();
        boolean replaced = false;
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i).id.equals(profile.id)) {
                list.set(i, profile);
                replaced = true;
                break;
            }
        }
        if (!replaced) {
            list.add(profile);
        }
        saveAll(list);
    }

    public void delete(String id) {
        List<ServerProfile> list = loadAll();
        list.removeIf(p -> p.id.equals(id));
        saveAll(list);
        if (id.equals(getLastProfileId())) {
            setLastProfileId(null);
        }
    }

    public String getLastProfileId() {
        return prefs.getString(KEY_LAST_ID, null);
    }

    public void setLastProfileId(String id) {
        if (id == null) {
            prefs.edit().remove(KEY_LAST_ID).apply();
        } else {
            prefs.edit().putString(KEY_LAST_ID, id).apply();
        }
    }

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEYSTORE_ALIAS)) {
            KeyStore.SecretKeyEntry entry = (KeyStore.SecretKeyEntry) ks.getEntry(KEYSTORE_ALIAS, null);
            return entry.getSecretKey();
        }
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(
                KEYSTORE_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return gen.generateKey();
    }

    private String encrypt(String plaintext) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] iv = cipher.getIV();
            byte[] ct = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            return "v1:" + Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP);
        } catch (Exception e) {
            return "plain:" + Base64.encodeToString(plaintext.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        }
    }

    private String decrypt(String stored) {
        try {
            if (stored.startsWith("v1:")) {
                String[] parts = stored.split(":", 3);
                if (parts.length != 3) return null;
                byte[] iv = Base64.decode(parts[1], Base64.NO_WRAP);
                byte[] ct = Base64.decode(parts[2], Base64.NO_WRAP);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(128, iv));
                return new String(cipher.doFinal(ct), StandardCharsets.UTF_8);
            }
            if (stored.startsWith("plain:")) {
                return new String(Base64.decode(stored.substring(6), Base64.NO_WRAP), StandardCharsets.UTF_8);
            }
            return stored;
        } catch (Exception e) {
            return null;
        }
    }
}
