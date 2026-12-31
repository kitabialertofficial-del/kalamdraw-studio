package io.kalamdraw.studio;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import io.kalamdraw.studio.render.BackgroundRendererPlugin;
import io.kalamdraw.studio.tts.NativeTtsPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundRendererPlugin.class);
        registerPlugin(NativeTtsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
