import React from 'react';
import * as ReactNativeWeb from 'react-native-web';
import {resolvePreviewUri} from './assetRegistry';

export * from 'react-native-web';

function mapSource(source: unknown): unknown {
  if (!source) {
    return source;
  }
  if (typeof source === 'string') {
    return {uri: resolvePreviewUri(source)};
  }
  if (Array.isArray(source)) {
    return source.map(item => mapSource(item));
  }
  if (typeof source === 'object' && source !== null && 'uri' in source) {
    const record = source as {uri?: string};
    if (record.uri) {
      return {...record, uri: resolvePreviewUri(record.uri)};
    }
  }
  return source;
}

const BaseImage = (ReactNativeWeb as unknown as {Image: React.ComponentType<Record<string, unknown>>}).Image;

const WebImage = React.forwardRef<unknown, Record<string, unknown>>(
  (props, ref) => {
    const nextProps: Record<string, unknown> = {...props};
    if ('source' in props) {
      nextProps.source = mapSource(props.source);
    }
    return React.createElement(BaseImage as React.ComponentType<Record<string, unknown>>, {
      ...nextProps,
      ref,
    });
  },
);
(WebImage as {displayName?: string}).displayName = 'PreviewImage';

const baseImageWithStatics = BaseImage as unknown as Record<string, unknown>;
['getSize', 'getSizeWithHeaders', 'prefetch', 'resolveAssetSource', 'queryCache'].forEach(
  key => {
    if (typeof baseImageWithStatics[key] !== 'undefined') {
      (WebImage as unknown as Record<string, unknown>)[key] = baseImageWithStatics[key];
    }
  },
);

export const Image = WebImage;

interface AlertButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: (value?: string) => void;
}

// react-native-web ships a no-op Alert, which would silently break delete
// confirmations and admin error feedback in the preview. Wire it to window.
export const Alert = {
  alert(
    title?: string,
    message?: string,
    buttons?: AlertButton[],
    _options?: unknown,
  ): void {
    const text = [title, message].filter(Boolean).join('\n\n');
    if (!buttons || buttons.length === 0) {
      window.alert(text);
      return;
    }
    const action =
      buttons.find(button => button.style !== 'cancel') || buttons[0];
    const cancels = buttons.filter(button => button.style === 'cancel');
    if (!action || !action.onPress) {
      window.alert(text || action?.text || 'Continue?');
      return;
    }
    const confirmed = window.confirm(text || action.text || 'Continue?');
    if (confirmed) {
      action.onPress();
    } else {
      cancels.forEach(button => button.onPress?.());
    }
  },
  prompt(
    title?: string,
    message?: string,
    _buttons?: AlertButton[],
    _options?: unknown,
  ): void {
    window.alert([title, message].filter(Boolean).join('\n\n'));
  },
};
