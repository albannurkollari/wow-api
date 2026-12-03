/** The arguments of a mock's nth call, failing the test plainly when there was no such call. */
export const nthCall = <Args extends unknown[]>(
  { mock }: { mock: { calls: Args[] } },
  index = 0,
): Args => {
  const call = mock.calls[index];
  if (!call) throw new Error(`Expected call ${index + 1}, but there were ${mock.calls.length}`);

  return call;
};

/** When a mock was first called, among every mock: to tell which of two ran first. */
export const firstCallOrder = ({ mock }: { mock: { invocationCallOrder: number[] } }) => {
  const [order] = mock.invocationCallOrder;
  if (order === undefined) throw new Error("Expected a call, but there was none");

  return order;
};
