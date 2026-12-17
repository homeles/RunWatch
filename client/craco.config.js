const { NormalModuleReplacementPlugin } = require('webpack');

// Leave the actual service modules identical to main. Static imports of the real
// socket module would open a network connection even if the mock won at runtime.
const demo = process.env.REACT_APP_DEMO_MODE === 'true';

module.exports = {
  plugins: [
    {
      plugin: {
        overrideWebpackConfig: ({ webpackConfig, context }) => {
          if (demo) {
            webpackConfig.plugins.push(
              new NormalModuleReplacementPlugin(/[/\\]api[/\\]apiService(?:\.js)?$/, require.resolve('./src/api/mockApiService')),
              new NormalModuleReplacementPlugin(/[/\\]api[/\\]socketService(?:\.js)?$/, require.resolve('./src/api/mockSocketService'))
            );
          }
          // Find the PostCSS loader and add tailwindcss
          const oneOfRule = webpackConfig.module.rules.find(rule => rule.oneOf);
          if (oneOfRule) {
            oneOfRule.oneOf.forEach(rule => {
              if (rule.use) {
                rule.use.forEach(loader => {
                  if (
                    loader.loader &&
                    loader.loader.includes('postcss-loader')
                  ) {
                    const postcssOptions = loader.options?.postcssOptions;
                    if (postcssOptions) {
                      const existingPlugins = postcssOptions.plugins || [];
                      postcssOptions.plugins = [
                        require('tailwindcss'),
                        require('autoprefixer'),
                        ...existingPlugins,
                      ];
                    }
                  }
                });
              }
            });
          }
          return webpackConfig;
        },
      },
    },
  ],
};
