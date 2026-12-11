(function () {
  'use strict';
  var strings = {
    en: {
      navigation: 'Chandelier navigation', chat: 'Chat', sessions: 'Sessions', status: 'Status',
      newChat: 'New conversation', emptyChat: 'No messages yet.',
      noDocument: 'No document open', activeDocument: 'Active: {doc}', originalDocument: 'Started in: {doc}',
      message: 'Message', placeholder: 'Write a message…', send: 'Send message',
      attachImage: 'Attach image', removeImage: 'Remove image', pastedImage: 'Screenshot', imageLoading: 'Loading image…',
      imageFormat: 'Choose a PNG or JPEG image.', imageSize: 'The image must be 2.5 MiB or smaller.',
      imageReadError: 'Could not open the image.', imageSendError: 'Could not save the image. Try sending again.',
      emptySessions: 'No saved conversations yet.', followDoc: 'Current document chat', noLinkedDoc: 'No linked document',
      language: 'Language', recentEvents: 'Recent events',
      share: 'Share Illustrator context', shareDescription: 'Share document and selection changes with connected agents.',
      online: 'Online', offline: 'Offline', starting: 'Starting…', error: 'Error',
      agentCount: '{count} connected clients', oneAgent: '1 connected client', noAgent: 'No client connected',
      listening: 'Listening on 127.0.0.1:{port}', bridgeHint: 'Start a panel-enabled agent or run chandelier-mcp codex-bridge.',
      noHost: 'Open this panel inside Illustrator.', noNode: 'Node.js is not enabled for this panel.',
      startupError: 'Could not start the panel: {detail}', you: 'You', agent: 'Agent',
      working: 'Working in Illustrator…', thinking: 'Thinking…', unread: 'Message sent…', nothing: 'No events yet',
      selection: 'Selected {count}{item}', selectionCleared: 'Selection cleared', document: 'Document: {doc}',
      saved: 'Saved: {doc}', edited: 'Edited: {doc}', paused: 'Sharing paused', resumed: 'Sharing resumed', afterAgent: ' · agent',
    },
    'zh-CN': {
      navigation: 'Chandelier 导航', chat: '聊天', sessions: '会话', status: '状态',
      newChat: '新建会话', emptyChat: '暂无消息',
      noDocument: '未打开文档', activeDocument: '当前文档：{doc}', originalDocument: '创建于：{doc}',
      message: '消息', placeholder: '输入消息…', send: '发送消息',
      attachImage: '添加图片', removeImage: '移除图片', pastedImage: '截图', imageLoading: '正在读取图片…',
      imageFormat: '请选择 PNG 或 JPEG 图片。', imageSize: '图片大小不能超过 2.5 MiB。',
      imageReadError: '无法打开图片。', imageSendError: '无法保存图片，请重试。',
      emptySessions: '暂无保存的会话', followDoc: '当前文档的聊天', noLinkedDoc: '未关联文档',
      language: '界面语言', recentEvents: '最近活动',
      share: '共享 Illustrator 上下文', shareDescription: '将文档和选区变化发送给已连接的助手。',
      online: '已连接', offline: '未连接', starting: '正在启动…', error: '出错',
      agentCount: '已连接 {count} 个客户端', oneAgent: '已连接 1 个客户端', noAgent: '未连接客户端',
      listening: '正在监听 127.0.0.1:{port}', bridgeHint: '请启动支持面板的助手，或运行 chandelier-mcp codex-bridge。',
      noHost: '请在 Illustrator 中打开此面板。', noNode: '此面板未启用 Node.js。',
      startupError: '无法启动面板：{detail}', you: '你', agent: '助手',
      working: '正在 Illustrator 中操作…', thinking: '正在思考…', unread: '消息已发送…', nothing: '暂无活动',
      selection: '已选中 {count} 个对象{item}', selectionCleared: '已清除选区', document: '文档：{doc}',
      saved: '已保存：{doc}', edited: '已编辑：{doc}', paused: '已暂停共享', resumed: '已恢复共享', afterAgent: ' · 助手',
    },
  };
  window.ChandelierI18n = {
    resolve: function (preference, host, browser) {
      if (Object.prototype.hasOwnProperty.call(strings, preference)) return preference;
      return /^zh(?:[-_]|$)/i.test(host || browser || '') ? 'zh-CN' : 'en';
    },
    text: function (locale, key, values) {
      return (strings[locale][key] || strings.en[key] || key).replace(/\{(\w+)\}/g, function (match, name) {
        return values && Object.prototype.hasOwnProperty.call(values, name) ? values[name] : match;
      });
    },
  };
})();
