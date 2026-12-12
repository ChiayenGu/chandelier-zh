// JXA helper. Each byte on stdin requests the current AppKit button state.
ObjC.import('Foundation');
ObjC.import('AppKit');
var stdin = $.NSFileHandle.fileHandleWithStandardInput;
var stdout = $.NSFileHandle.fileHandleWithStandardOutput;
var up = $('0\n').dataUsingEncoding($.NSUTF8StringEncoding);
var down = $('1\n').dataUsingEncoding($.NSUTF8StringEncoding);
while (Number(stdin.readDataOfLength(1).length) !== 0) {
  stdout.writeData(Number($.NSEvent.pressedMouseButtons) ? down : up);
}
