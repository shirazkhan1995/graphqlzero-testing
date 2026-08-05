// Operation documents live apart from the specs so they can be linted, reused
// across tests, and later swapped for generated types or persisted-query hashes.
// Arguments always go through variables, never string interpolation.

export const GET_POST = `
  query GetPost($id: ID!) {
    post(id: $id) {
      id
      title
      body
    }
  }
`;

export const GET_POSTS_PAGE = `
  query GetPostsPage($options: PageQueryOptions) {
    posts(options: $options) {
      data {
        id
      }
      links {
        first { page }
        prev { page }
        next { page }
        last { page }
      }
      meta {
        totalCount
      }
    }
  }
`;

export const CREATE_POST = `
  mutation CreatePost($input: CreatePostInput!) {
    createPost(input: $input) {
      id
      title
      body
    }
  }
`;

export const UPDATE_POST = `
  mutation UpdatePost($id: ID!, $input: UpdatePostInput!) {
    updatePost(id: $id, input: $input) {
      id
      title
      body
    }
  }
`;

export const DELETE_POST = `
  mutation DeletePost($id: ID!) {
    deletePost(id: $id)
  }
`;

// Nullability mirrors the schema. graphqlzero declares no non-null fields on
// Post, so a null is legal here and only a business rule can call it a failure.
export interface GetPostResult {
    post: { id: string | null; title: string | null; body: string | null };
}

export interface PostsPageResult {
    posts: {
        data: { id: string }[];
        links: Record<'first' | 'prev' | 'next' | 'last', { page: number } | null> | null;
        meta: { totalCount: number };
    };
}

export interface CreatePostResult {
    createPost: { id: string; title: string; body: string };
}

export interface UpdatePostResult {
    updatePost: { id: string; title: string; body: string };
}

export interface DeletePostResult {
    deletePost: boolean;
}
