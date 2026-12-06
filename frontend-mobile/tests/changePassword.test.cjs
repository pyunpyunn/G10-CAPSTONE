const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function setup({ platform = 'android', patch = async () => ({ data: { message: 'Password changed successfully.' } }), remembered = async () => null, saveRemembered = async () => {} } = {}) {
  const exports = {};
  const slots = [];
  let cursor = 0;
  let scrollCount = 0;
  const source = fs.readFileSync(path.join(__dirname, '../components/ChangePasswordSection.tsx'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;

  vm.runInNewContext(code, {
    exports,
    requestAnimationFrame: (callback) => callback(),
    require(name) {
      if (name === 'react') {
        return {
          useState(initial) {
            const index = cursor++;
            if (!(index in slots)) slots[index] = initial;
            return [slots[index], (next) => {
              slots[index] = typeof next === 'function' ? next(slots[index]) : next;
            }];
          },
          useRef(initial) {
            const index = cursor++;
            if (!(index in slots)) slots[index] = { current: initial };
            return slots[index];
          },
        };
      }
      if (name === 'react/jsx-runtime') return require(name);
      if (name === 'react-native') return {
        findNodeHandle: (input) => input?.handle ?? null,
        Platform: { OS: platform },
        StyleSheet: { create: (styles) => styles },
        ...Object.fromEntries([
          'KeyboardAvoidingView', 'Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View',
        ].map((type) => [type, type])),
      };
      if (name === '@expo/vector-icons/Ionicons') return { default: 'Ionicons' };
      if (name === 'axios') return { isAxiosError: (error) => Boolean(error?.isAxiosError) };
      if (name === '@/api/client') return { api: { patch } };
      if (name === '@/constants/resqTheme') return {
        palette: { border: '', borderStrong: '', card: '', navActive: '', page: '', safe: '', text: '', textSoft: '', unsafe: '#d00' },
        radius: { lg: 12, md: 8 },
        spacing: { lg: 16, md: 12, sm: 8, xs: 4 },
      };
      if (name === '@/utils/secureStorage') return {
        getRememberedCredentials: remembered,
        saveRememberedCredentials: saveRemembered,
      };
      if (name === '@/utils/passwordPolicy') return {
        passwordPolicyError(password) {
          if (password.length > 128) return 'Password is too long.';
          if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) {
            return 'Password must be at least 8 characters and contain an uppercase letter, a number, and a symbol.';
          }
          return null;
        },
      };
      if (name === '@/components/household/HouseholdUI') return { HouseholdButton: 'HouseholdButton' };
      throw new Error(`Unexpected import ${name}`);
    },
  });

  function render() {
    cursor = 0;
    const nodes = [];
    function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      nodes.push(node);
      walk(node.props?.children);
    }
    walk(exports.ChangePasswordSection({
      accountIdentifiers: ['HH-001'],
      standaloneButton: true,
      settingsRow: true,
      pairedActions: true,
      pairedUpdateTone: 'nav',
    }));
    return nodes;
  }

  function find(nodes, type, predicate = () => true) {
    const node = nodes.find((item) => item.type === type && predicate(item));
    assert.ok(node, `Expected ${type} node`);
    return node;
  }

  function open() {
    let nodes = render();
    find(nodes, 'HouseholdButton', (node) => node.props.label === 'Change password').props.onPress();
    nodes = render();
    assert.equal(find(nodes, 'Modal').props.visible, true);
    return nodes;
  }

  function enterPasswords(nodes, values = ['OldPass1!', 'NewPass2!', 'NewPass2!']) {
    const inputs = nodes.filter((node) => node.type === 'TextInput');
    values.forEach((value, index) => inputs[index].props.onChangeText(value));
  }

  function focusedField(nodes, index) {
    const scroll = find(nodes, 'ScrollView');
    scroll.props.ref.current = {
      scrollResponderScrollNativeHandleToKeyboard() { scrollCount++; },
    };
    const input = nodes.filter((node) => node.type === 'TextInput')[index];
    input.props.ref({ handle: index + 1, focus() {} });
    input.props.onFocus();
  }

  return {
    find,
    focusedField,
    getScrollCount: () => scrollCount,
    open,
    render,
    enterPasswords,
  };
}

test('household settings control opens a modal and cancel/back closes it and clears the fields', () => {
  const screen = setup();
  let nodes = screen.open();
  assert.deepEqual(nodes.filter((node) => node.type === 'TextInput').map((input) => input.props.placeholder), [
    'Current password',
    'New password',
    'Confirm new password',
  ]);
  assert.deepEqual(nodes.filter((node) => node.type === 'TextInput').map((input) => input.props.accessibilityLabel), [
    'Current password',
    'New password',
    'Confirm new password',
  ]);
  nodes.filter((node) => node.type === 'TextInput')[0].props.onChangeText('Sensitive1!');
  nodes = screen.render();
  screen.find(nodes, 'Modal').props.onRequestClose();
  nodes = screen.render();
  assert.equal(screen.find(nodes, 'Modal').props.visible, false);

  nodes = screen.open();
  assert.equal(nodes.filter((node) => node.type === 'TextInput')[0].props.value, '');
  assert.equal(nodes.filter((node) => node.type === 'TextInput')[0].props.secureTextEntry, true);
  screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Cancel').props.onPress();
  assert.equal(screen.find(screen.render(), 'Modal').props.visible, false);
});

test('invalid input shows validation feedback and never calls the password API', async () => {
  let requests = 0;
  const screen = setup({ patch: async () => { requests++; return { data: {} }; } });
  let nodes = screen.open();
  await screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = screen.render();
  assert.deepEqual(
    nodes.filter((node) => node.type === 'Text' && node.props.accessibilityRole === 'alert').map((node) => node.props.children),
    ['Current password is required.', 'New password is required.', 'Confirm new password is required.'],
  );
  assert.deepEqual(nodes.filter((node) => node.type === 'TextInput').map((input) => input.props.accessibilityHint), [
    'Current password is required.',
    'New password is required.',
    'Confirm new password is required.',
  ]);

  nodes = screen.render();
  screen.enterPasswords(nodes, ['OldPass1!', 'short', 'short']);
  nodes = screen.render();
  screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = screen.render();
  assert.match(screen.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, /at least 8 characters/);
  nodes.filter((node) => node.type === 'TextInput')[1].props.onChangeText('NewPass2!');
  nodes.filter((node) => node.type === 'TextInput')[2].props.onChangeText('OtherPass3!');
  nodes = screen.render();
  screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = screen.render();
  assert.equal(screen.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, 'New password and confirmation do not match.');
  assert.equal(nodes.filter((node) => node.type === 'TextInput')[2].props.accessibilityHint, 'New password and confirmation do not match.');
  nodes.filter((node) => node.type === 'TextInput')[1].props.onChangeText('OldPass1!');
  nodes.filter((node) => node.type === 'TextInput')[2].props.onChangeText('OldPass1!');
  nodes = screen.render();
  screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = screen.render();
  assert.equal(screen.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, 'Choose a different new password.');
  assert.equal(requests, 0);
});

test('password update submits once, blocks dismissal while saving, then closes with success feedback', async () => {
  let complete;
  let request;
  let requests = 0;
  const screen = setup({
    patch: (url, payload) => {
      requests++;
      request = { url, payload };
      return new Promise((resolve) => { complete = resolve; });
    },
  });
  let nodes = screen.open();
  screen.enterPasswords(nodes);
  nodes = screen.render();
  const update = screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password');
  update.props.onPress();
  update.props.onPress();
  assert.equal(requests, 1);
  assert.equal(request.url, '/profile/password');
  assert.deepEqual({ ...request.payload }, {
    current_password: 'OldPass1!',
    password: 'NewPass2!',
    password_confirmation: 'NewPass2!',
  });

  nodes = screen.render();
  assert.equal(screen.find(nodes, 'Modal').props.visible, true);
  assert.equal(nodes.filter((node) => node.type === 'TextInput').every((input) => input.props.editable === false), true);
  assert.equal(screen.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Updating...').props.disabled, true);
  screen.find(nodes, 'Modal').props.onRequestClose();
  assert.equal(screen.find(screen.render(), 'Modal').props.visible, true);

  complete({ data: { message: 'Password changed successfully.' } });
  await new Promise(setImmediate);
  nodes = screen.render();
  assert.equal(screen.find(nodes, 'Modal').props.visible, false);
  assert.equal(screen.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, 'Password changed successfully.');
});

test('server and network errors stay visible, and remembered-credential failures retain their warning', async () => {
  const serverFailure = setup({
    patch: async () => {
      throw { isAxiosError: true, response: { data: { errors: { password: ['Password policy rejected the value.'] } } } };
    },
  });
  let nodes = serverFailure.open();
  serverFailure.enterPasswords(nodes);
  nodes = serverFailure.render();
  await serverFailure.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = serverFailure.render();
  assert.equal(serverFailure.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, 'Password policy rejected the value.');
  assert.equal(nodes.filter((node) => node.type === 'TextInput')[1].props.accessibilityHint, 'Password policy rejected the value.');
  assert.equal(serverFailure.find(nodes, 'Modal').props.visible, true);

  const networkFailure = setup({ patch: async () => { throw new Error('offline'); } });
  nodes = networkFailure.open();
  networkFailure.enterPasswords(nodes);
  nodes = networkFailure.render();
  await networkFailure.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = networkFailure.render();
  assert.match(networkFailure.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, /Check your connection/);

  const rememberedFailure = setup({
    remembered: async () => { throw new Error('secure storage unavailable'); },
  });
  nodes = rememberedFailure.open();
  rememberedFailure.enterPasswords(nodes);
  nodes = rememberedFailure.render();
  await rememberedFailure.find(nodes, 'HouseholdButton', (node) => node.props.label === 'Update password').props.onPress();
  nodes = rememberedFailure.render();
  assert.match(rememberedFailure.find(nodes, 'Text', (node) => node.props.accessibilityRole === 'alert').props.children, /Remembered credentials could not be updated/);
  assert.equal(rememberedFailure.find(nodes, 'Modal').props.visible, false);
});

test('keyboard-aware modal scrolls the focused field into view on iOS and Android', () => {
  for (const platform of ['ios', 'android']) {
    const screen = setup({ platform });
    const nodes = screen.open();
    assert.equal(screen.find(nodes, 'KeyboardAvoidingView').props.behavior, platform === 'ios' ? 'padding' : 'height');
    assert.equal(screen.find(nodes, 'ScrollView').props.keyboardShouldPersistTaps, 'always');
    assert.equal(screen.find(nodes, 'ScrollView').props.keyboardDismissMode, 'none');
    assert.equal(screen.find(nodes, 'ScrollView').props.automaticallyAdjustKeyboardInsets, platform === 'ios');
    assert.equal(screen.find(nodes, 'ScrollView').props.contentContainerStyle.flexGrow, 1);
    screen.focusedField(nodes, 2);
    assert.equal(screen.getScrollCount(), 1);
  }
});
