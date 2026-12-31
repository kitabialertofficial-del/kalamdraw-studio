package io.kalamdraw.studio;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import io.kalamdraw.studio.render.BackgroundRendererPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundRendererPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
